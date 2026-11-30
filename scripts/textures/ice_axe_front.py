"""
The ice axe of «Лёд» seen by the one who swung it (owner, 27.11.2026: «повернуть со стороны игрока… как игрок сидит к монитору,
и будто он замахивается… зубилом, который вгрызается вперед, только чуть-чуть под наклоном влево… как будто он вгрызся, и сделай
какие-то трещины, или чтобы видно было, что это лед»; 28.11.2026: «заворачиваешь кисть влево… чтобы ее левую сторону ледоруба
было видно под углом… как будто ударили не прямо, а под углом влево» — render.html's `twist`).

The axe is the game's own Red Rebel: its model and textures read from the offline game copy (scripts/textures/ice-axe-front:
extract.py, then render.html drawn by shoot.mjs — the axe alone and its shadow on the ice alone; nothing of the game is kept in
the repository). This script lays the ice broken by the blow (ice_fracture.py: crushed white at the head, straight cracks with
their silver planes going out from it, the longest down along the pick hidden in the ice, the broken rings of a web round it,
every edge sharp) — then the shadow, then the axe; crops and scales it to src/assets/textures/winter/ice-axe.webp and prints the
numbers src/winter/iceAxeBox.ts needs.

The blow's ice is broken the way real ice is (owner, 30.11.2026: «я не вижу реалистичных текстур расколотого льда»): a crater
of crushed white grains, the spalled facets round it between the cracks, each catching the light its own way, shell-shaped
scars knocked off its rim, and cracks wide enough to be seen at the size it is shown. Under it all the pick that went into the
ice is seen through it, dulled and greyed by the ice in front of it, fainter the deeper it goes (owner, the same day: «где у
него зубило… должно быть видно вот это острие, которое внутри льда… приглушенное чуть») — render.html's `only=buried`.

  python scripts/textures/ice_axe_front.py <axe.png> <shadow.png> <blow x> <blow y> <entry x> <entry y> [out.webp] [buried.png]
"""
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ice_fracture import DARK, ICE, WHITE, Layers, _lerp, _rough, bubble, chip, crack, impact  # noqa: E402

HEIGHT = 780
SS = 3


def _point_at(pts, r, center):
    """The point of a ray `pts` at distance `r` from `center` (its last point if it is shorter)."""
    for i in range(len(pts) - 1):
        d0, d1 = math.dist(pts[i], center), math.dist(pts[i + 1], center)
        if d0 <= r <= d1 and d1 > d0:
            return _lerp(pts[i], pts[i + 1], (r - d0) / (d1 - d0))
    return pts[-1]


def _shrink(pts, k):
    mx, my = sum(x for x, _ in pts) / len(pts), sum(y for _, y in pts) / len(pts)
    return [(mx + (x - mx) * k, my + (y - my) * k) for x, y in pts]


def spalled(L, rnd, rays, center, crushed, radius):
    """
    The plates of ice the blow broke off round the crater, between the cracks of the star (ice spalls in plates, not in a web):
    each a shallow scoop with a broken, shell-curved outer edge, tilted its own way — the ones facing the light (from the upper
    left) pale and bright-edged, the others in shade with the dark step under their rim; each a little lighter towards its
    middle, in sharp steps, as a curved scar is.
    """
    cx, cy = center
    for (_, p1), (_, p2) in zip(rays, rays[1:] + rays[:1]):
        if rnd.random() < 0.18:
            continue
        r0 = crushed * rnd.uniform(0.9, 1.05)
        r1 = radius * rnd.uniform(0.16, 0.34)
        a0, a1 = _point_at(p1, r0, center), _point_at(p2, r0, center)
        b0, b1 = _point_at(p1, r1 * rnd.uniform(0.8, 1.0), center), _point_at(p2, r1 * rnd.uniform(0.8, 1.0), center)
        # the outer edge: a shell-curved arc out past the chord, broken into short straight runs
        rim = []
        steps = rnd.randint(5, 8)
        mid = _lerp(b0, b1, 0.5)
        out = math.dist(mid, center) or 1.0
        bow = math.dist(b0, b1) * rnd.uniform(0.12, 0.3)
        for k in range(steps + 1):
            t = k / steps
            x, y = _lerp(b1, b0, t)
            lift = math.sin(t * math.pi) * bow * rnd.uniform(0.75, 1.2)
            rim.append((x + (mid[0] - cx) / out * lift, y + (mid[1] - cy) / out * lift))
        plate = [a0, a1] + rim
        mx, my = sum(x for x, _ in plate) / len(plate), sum(y for _, y in plate) / len(plate)
        facing = ((mx - cx) * -0.6 + (my - cy) * -0.8) / (math.dist((mx, my), center) or 1)
        lit = facing + rnd.uniform(-0.5, 0.5) > 0.05
        if lit:
            for k, level in ((1.0, 72), (0.74, 98), (0.48, 128)):
                L.polygon(_shrink(plate, k), ICE + (level,))
            L.line(rim, WHITE + (235,), 1.1)
        else:
            for k, level in ((1.0, 84), (0.7, 56)):
                L.polygon(_shrink(plate, k), DARK + (level,))
            L.line([(x + 0.6, y + 0.9) for x, y in rim], DARK + (150,), 1.6)
            L.line(rim, ICE + (190,), 0.8)
        # ripples of the scar following its rim
        for share in (0.55, 0.8):
            L.line([_lerp((mx, my), p, share) for p in rim[1:-1]], ICE + (70 if lit else 46,), 0.5)


def crater(L, rnd, center, crushed, squash):
    """The crushed ice where the head struck: white grains packed in, a few dark holes between them, whitest in the middle."""
    cx, cy = center
    for share, level in ((1.15, 150), (0.85, 205), (0.55, 245)):
        L.polygon(_rough(rnd, cx, cy, crushed * share, squash, 22, 0.24), ICE + (level,), 'lines')
    for _ in range(int(crushed * 34)):
        a, r = rnd.uniform(0, 2 * math.pi), crushed * 1.2 * math.sqrt(rnd.random())
        x, y = cx + math.cos(a) * r, cy + math.sin(a) * r * squash
        s = rnd.uniform(0.7, 2.2)
        turn = rnd.uniform(0, math.pi)
        grain = [(x + math.cos(turn + t) * s * rnd.uniform(0.6, 1.2), y + math.sin(turn + t) * s * rnd.uniform(0.6, 1.2)) for t in (0, 1.7, 3.3, 4.8)]
        if rnd.random() < 0.22:
            L.polygon(grain, DARK + (rnd.randint(60, 130),), 'lines')
        else:
            L.polygon(grain, WHITE + (rnd.randint(150, 255),), 'lines')


def broken_ice(size, blow, entry=None, seed=13, scale=1.0):
    """
    The ice where the head struck (ice_fracture.py, owner 30.11.2026: «Супер реалистичный лед нужен… Должны прям четкие, классные
    фигуры»; then «я не вижу реалистичных текстур расколотого льда»): the split down along the pick, the star of straight cracks out
    of the blow with their silver planes (no rings of a web: they read as glass), the plates spalled off between them, the crater
    of crushed white ice, the milky ice the blow stressed round it, shell-shaped scars knocked off its rim, and air. Every edge
    sharp.
    """
    rnd = random.Random(seed)
    w, h = size
    L = Layers(w, h, SS)
    bx, by = blow
    squash = 0.8
    crushed = 36 * scale
    radius = 250 * scale
    down = math.pi / 2
    # the ice whitened by the blow round the crater, in sharp steps
    for share, level in ((3.4, 14), (2.6, 20), (1.9, 28)):
        L.polygon(_rough(rnd, bx, by, crushed * share, squash, 16, 0.2), ICE + (level,))
    if entry:
        down = math.atan2(entry[1] - by, entry[0] - bx)
        crack(L, rnd, bx, by + 4, down, math.dist(blow, entry) + 80, 2.6 * scale, 12 * scale, 0.8, 1, 0.08, 0.8, 0.25)
    rays = impact(L, rnd, bx, by, radius, crushed, squash, down, 1.0, 3.6 * scale, web=False)
    spalled(L, rnd, rays, (bx, by), crushed, radius)
    crater(L, rnd, (bx, by), crushed, squash)
    # shell-shaped scars knocked off the rim, opening away from the blow
    for _ in range(6):
        a = rnd.uniform(0, 2 * math.pi)
        r = crushed * rnd.uniform(1.15, 1.7)
        chip(L, rnd, bx + math.cos(a) * r, by + math.sin(a) * r * squash, rnd.uniform(9, 15) * scale, a + math.pi / 2)
    # air in the ice about it
    for _ in range(22):
        a, r = rnd.uniform(0, 2 * math.pi), radius * rnd.uniform(0.3, 0.8)
        bubble(L, rnd, bx + math.cos(a) * r, by + math.sin(a) * r * squash, rnd.uniform(1.0, 2.6), rnd.uniform(0.5, 0.9))
    return L.picture((w, h))


def dulled(buried, entry, tip):
    """
    The pick inside the ice as it is seen through it: its steel still there, a little greyed and blued by the ice in front of it
    and a little soft, fainter the deeper it goes (from where it went in to its tip).
    """
    a = np.asarray(buried.convert('RGBA')).astype(np.float32)
    rgb, alpha = a[..., :3], a[..., 3] / 255
    grey = rgb.mean(axis=2, keepdims=True)
    tint = np.array([190, 210, 226], np.float32)
    rgb = (rgb * 0.55 + grey * 0.45) * 0.85 + tint * 0.15 + 18
    ys, xs = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    ex, ey = entry
    tx, ty = tip
    span = math.dist(entry, tip) or 1.0
    deep = np.clip(((xs - ex) * (tx - ex) + (ys - ey) * (ty - ey)) / span ** 2, 0, 1)
    alpha = alpha * (0.95 - 0.3 * deep)
    out = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), alpha[..., None] * 255]).astype(np.uint8), 'RGBA')
    # the ice's pale rim round the steel inside it (the light bent at its edges), so it reads at the size it is shown
    mask = Image.fromarray((np.asarray(buried)[..., 3] > 40).astype(np.uint8) * 255)
    rim = np.asarray(mask.filter(ImageFilter.MaxFilter(7))).astype(np.float32) - np.asarray(mask).astype(np.float32)
    rim = np.clip(rim, 0, 255) / 255 * (0.42 - 0.22 * deep)
    halo = Image.fromarray(np.dstack([np.full(rim.shape + (3,), (226, 238, 247), np.float32), rim[..., None] * 255]).astype(np.uint8), 'RGBA')
    halo.alpha_composite(out)
    return halo.filter(ImageFilter.GaussianBlur(0.6))


def main():
    axe_path, shadow_path = sys.argv[1], sys.argv[2]
    blow = (float(sys.argv[3]), float(sys.argv[4]))
    entry = (float(sys.argv[5]), float(sys.argv[6]))
    out = sys.argv[7] if len(sys.argv) > 7 else 'src/assets/textures/winter/ice-axe.webp'
    axe = Image.open(axe_path).convert('RGBA')
    shadow = Image.open(shadow_path).convert('RGBA')
    picture = Image.new('RGBA', axe.size, (0, 0, 0, 0))
    if len(sys.argv) > 8:
        buried = Image.open(sys.argv[8]).convert('RGBA')
        box = buried.getbbox()
        # from where the head struck down to the farthest point of the pick (its lower left)
        tip = (box[0], box[3]) if box else entry
        picture.alpha_composite(dulled(buried, blow, tip))
    picture.alpha_composite(broken_ice(axe.size, blow, entry))
    picture.alpha_composite(shadow)
    picture.alpha_composite(axe)
    alpha = np.array(picture.split()[3])
    rows = np.where(alpha.max(axis=1) > 10)[0]
    cols = np.where(alpha.max(axis=0) > 10)[0]
    pad = 8
    top, bottom = max(0, rows[0] - pad), min(alpha.shape[0], rows[-1] + pad + 1)
    left, right = max(0, cols[0] - pad), min(alpha.shape[1], cols[-1] + pad + 1)
    picture = picture.crop((left, top, right, bottom))
    axe_alpha = np.array(axe.crop((left, top, right, bottom)).split()[3])
    axe_rows = np.where(axe_alpha.max(axis=1) > 40)[0]
    scale = HEIGHT / picture.height
    final = picture.resize((round(picture.width * scale), HEIGHT), Image.LANCZOS)
    final.save(out, 'WEBP', quality=92, method=6)
    print(f'{out}: {final.width} x {final.height}')
    print(f'RATIO = {final.width} / {final.height}')
    print(f'HEAD = {round(axe_rows[0] * scale)} / {final.height}   (the head\'s top)')
    print(f'END = {round(axe_rows[-1] * scale)} / {final.height}   (the grip\'s end)')
    print(f'BLOW = {round((blow[0] - left) * scale)}, {round((blow[1] - top) * scale)}   (where the head struck the ice)')


if __name__ == '__main__':
    main()
