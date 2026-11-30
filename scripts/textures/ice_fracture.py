"""
Crisp fractured clear ice for «Лёд» (owner, 30.11.2026: «сделать трещины и текстуры более намного реалистичны. Супер
реалистичный лед нужен. Не должно быть таких смазанных, кривых текстур. Должны прям четкие, классные фигуры»).

Ice breaks brittle: a crack runs straight, turns at sharp angles, branches off at a sharp angle, and is a hairline on the surface
with the split plane under it catching the light as a silver sheet on one side, streaked across with hackle marks; it is bright
where the light meets the plane and almost unseen where it does not. Nothing here is blurred: every line and every sheet has a
sharp edge, drawn several times larger and brought down to size, and the pictures are made twice as large as they are shown,
so they stay sharp on a high-density screen.

  - `crack` / `trace`: one crack, its plane, hackles, the dark gap under its edge, glints, its branches;
  - `impact`: where a blow struck — crushed white ice, chips, a star of straight cracks out of it and the broken rings of a web;
  - `bubble`, `chip`, `star`: air caught in the ice, a shell-shaped chip knocked off its surface, a few cracks out of one point;
  - run as a script: the blocks' tile, src/assets/textures/winter/ice.webp and ice-faint.webp (2048 px for 1024 CSS px, tiles).

Seeded: the same pictures every run.

    python scripts/textures/ice_fracture.py   (numpy, Pillow)
"""
import math
import os
import random

from PIL import Image, ImageDraw

ICE = (236, 243, 249)
WHITE = (255, 255, 255)
DARK = (0, 6, 14)
OUT = os.environ.get('ICE_OUT') or os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'textures', 'winter')


class Layers:
    """Two layers drawn large (`scale` px per unit): the sheets under, the lines over. `wrap`: drawn so the picture tiles."""

    def __init__(self, width, height, scale, wrap=False):
        self.width, self.height, self.scale, self.wrap = width, height, scale, wrap
        size = (round(width * scale), round(height * scale))
        self.sheets = Image.new('RGBA', size, (0, 0, 0, 0))
        self.lines = Image.new('RGBA', size, (0, 0, 0, 0))
        self.draw = {'sheets': ImageDraw.Draw(self.sheets), 'lines': ImageDraw.Draw(self.lines)}

    def _shifts(self, pts):
        if not self.wrap:
            return [(0.0, 0.0)]
        xs = [x for x, _ in pts]
        ys = [y for _, y in pts]
        out = []
        for dx in (-self.width, 0, self.width):
            if max(xs) + dx < -4 or min(xs) + dx > self.width + 4:
                continue
            for dy in (-self.height, 0, self.height):
                if max(ys) + dy < -4 or min(ys) + dy > self.height + 4:
                    continue
                out.append((dx, dy))
        return out

    def polygon(self, pts, fill, layer='sheets'):
        s = self.scale
        for dx, dy in self._shifts(pts):
            self.draw[layer].polygon([((x + dx) * s, (y + dy) * s) for x, y in pts], fill=fill)

    def line(self, pts, fill, width, layer='lines'):
        s = self.scale
        w = max(1, round(width * s))
        for dx, dy in self._shifts(pts):
            self.draw[layer].line([((x + dx) * s, (y + dy) * s) for x, y in pts], fill=fill, width=w, joint='curve')

    def picture(self, size):
        """Both layers, brought down to `size` px with their edges kept sharp (premultiplied, Lanczos)."""
        both = Image.alpha_composite(self.sheets, self.lines)
        return both.convert('RGBa').resize(size, Image.LANCZOS).convert('RGBA')


def _lerp(p, q, t):
    return (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)


def _rot(dx, dy, a):
    return dx * math.cos(a) - dy * math.sin(a), dx * math.sin(a) + dy * math.cos(a)


def trace(L, rnd, pts, width, plane, bright=1.0, side=None, alpha=1.0):
    """
    A crack through `pts`: the silver plane of the split going down into the ice on one side (`side` ±1) — as wide as it dips,
    its far edge (where it ends deep down) uneven, now and then twisting over to the other side — brightest at the crack and
    fading in sharp steps to that sharp far edge, a feather of fine barbs in it (the plume a fracture leaves as it runs); the dark
    gap under its edge; the hairline itself, brighter and dimmer by turns; glints where it is brightest. `alpha` scales it all.
    """
    n = len(pts) - 1
    if n < 1:
        return
    lengths = [math.dist(pts[i], pts[i + 1]) for i in range(n)]
    total = sum(lengths) or 1.0
    side = side if side is not None else rnd.choice((-1, 1))
    # the plane's width at each point: narrowing to the crack's end, uneven, nought where it twists over
    sides, widths = [], []
    run = 0.0
    for i in range(n + 1):
        t = run / total
        if i < n:
            run += lengths[i]
        if 0 < i < n and rnd.random() < 0.1:
            side = -side
            widths.append(0.0)
        else:
            widths.append(plane * (1 - 0.62 * t) * rnd.uniform(0.5, 1.3))
        sides.append(side)
    level = rnd.uniform(0.62, 1.0)
    run = 0.0
    for i in range(n):
        p, q = pts[i], pts[i + 1]
        seg = lengths[i]
        if seg < 1e-6:
            continue
        level = min(1.0, max(0.3, level + rnd.uniform(-0.2, 0.2)))
        b = level * bright * alpha
        t0 = run / total
        run += seg
        ux, uy = (q[0] - p[0]) / seg, (q[1] - p[1]) / seg
        sd = sides[i + 1] if widths[i] == 0 else sides[i]
        nx, ny = -uy * sd, ux * sd
        w0, w1 = widths[i], widths[i + 1]
        if plane > 0 and max(w0, w1) > 0.3:
            # the sheet in steps: widest and faintest first, each narrower one brighter over it
            steps = 7
            for k in range(steps):
                share = 1 - k / steps
                a = int((12 + 64 * ((k + 1) / steps) ** 1.7) * b)
                L.polygon([p, q, (q[0] + nx * w1 * share, q[1] + ny * w1 * share), (p[0] + nx * w0 * share, p[1] + ny * w0 * share)], ICE + (a,))
            # its far edge, sharp and faint
            L.line([(p[0] + nx * w0, p[1] + ny * w0), (q[0] + nx * w1, q[1] + ny * w1)], ICE + (int(72 * b),), 0.26, 'sheets')
            # the plume: barbs out of an axis in the sheet, slanting the way the crack ran, curving towards its edges
            every = rnd.uniform(1.6, 2.4)
            count = max(1, int(seg / every))
            for k in range(count):
                u = (k + rnd.uniform(0.2, 0.8)) / count
                w = w0 + (w1 - w0) * u
                if w < 1.4:
                    continue
                axis = rnd.uniform(0.4, 0.55) * w
                ax, ay = p[0] + (q[0] - p[0]) * u + nx * axis, p[1] + (q[1] - p[1]) * u + ny * axis
                for toward in (1, -1):
                    room = (w - axis) if toward > 0 else axis
                    slant = rnd.uniform(0.55, 0.9)
                    reach = room / math.sin(slant) * rnd.uniform(0.6, 0.98)
                    bx, by = ux * math.cos(slant) + nx * toward * math.sin(slant), uy * math.cos(slant) + ny * toward * math.sin(slant)
                    mid = (ax + bx * reach * 0.55, ay + by * reach * 0.55)
                    end = (ax + (bx * 0.75 + ux * 0.25) * reach, ay + (by * 0.75 + uy * 0.25) * reach)
                    L.line([(ax, ay), mid, end], ICE + (int(rnd.uniform(52, 108) * b),), 0.22, 'sheets')
        lw = max(0.3, width * (1 - 0.6 * t0))
        L.line([(p[0] + 0.4 - nx * 0.15, p[1] + 0.55 - ny * 0.15), (q[0] + 0.4 - nx * 0.15, q[1] + 0.55 - ny * 0.15)], DARK + (int(120 * b),), lw * 1.3)
        L.line([p, q], ICE + (int(235 * b),), lw)
        if level > 0.76 and rnd.random() < 0.34:
            u = rnd.uniform(0.05, 0.65)
            L.line([_lerp(p, q, u), _lerp(p, q, min(1.0, u + rnd.uniform(0.12, 0.32)))], WHITE + (int(255 * min(1.0, alpha * 1.1)),), lw * 1.2)


def path(rnd, x, y, angle, length, straight=0.2):
    """Straight runs turning at sharp angles, each run a little broken along itself as ice breaks."""
    pts = [(x, y)]
    left = length
    while left > 1e-6:
        step = min(left, rnd.uniform(0.11, 0.24) * length)
        angle += rnd.uniform(-straight, straight)
        parts = rnd.randint(1, 3)
        for _ in range(parts):
            a = angle + rnd.uniform(-0.055, 0.055)
            x, y = x + math.cos(a) * step / parts, y + math.sin(a) * step / parts
            pts.append((x, y))
        left -= step
    return pts


def crack(L, rnd, x, y, angle, length, width, plane, bright=1.0, depth=0, straight=0.2, alpha=1.0, branch=0.3):
    """A crack out of (x, y) and the branches it sends off at sharp angles; its points."""
    pts = path(rnd, x, y, angle, length, straight)
    trace(L, rnd, pts, width, plane, bright, alpha=alpha)
    if depth < 2:
        run = 0.0
        total = sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1)) or 1.0
        for i in range(1, len(pts) - 1):
            run += math.dist(pts[i - 1], pts[i])
            if rnd.random() < branch * (1 - run / total):
                a = math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]) + rnd.choice((-1, 1)) * rnd.uniform(0.42, 1.05)
                crack(L, rnd, pts[i][0], pts[i][1], a, (total - run) * rnd.uniform(0.22, 0.5), width * 0.62, plane * 0.55,
                      bright * rnd.uniform(0.62, 0.95), depth + 1, straight, alpha, branch * 0.8)
    return pts


def _at_distance(pts, center, r):
    """The first point of `pts` as far as `r` from `center` (between two of them), or None."""
    for i in range(len(pts) - 1):
        d0, d1 = math.dist(pts[i], center), math.dist(pts[i + 1], center)
        if d0 <= r <= d1 and d1 > d0:
            return _lerp(pts[i], pts[i + 1], (r - d0) / (d1 - d0))
    return None


def impact(L, rnd, cx, cy, radius, crushed, squash=0.8, skip=None, alpha=1.0, width=1.3, web=True):
    """
    Where a blow struck the ice: crushed white ice with chips about it, a star of straight cracks out of it (longer downwards and to
    the sides), and between them the broken rings of a web, straight chords from crack to crack. `skip`: an angle no ray goes
    along (the long split the caller draws there). `web=False`: no rings (the ice axe's ice: rings read as glass there).
    """
    rays = []
    count = rnd.randint(10, 13)
    start = rnd.uniform(0, 2 * math.pi)
    for k in range(count):
        a = start + (k + rnd.uniform(-0.3, 0.3)) * 2 * math.pi / count
        if skip is not None and abs(math.atan2(math.sin(a - skip), math.cos(a - skip))) < 0.28:
            continue
        length = radius * rnd.uniform(0.42, 1.0) * (1.18 if math.sin(a) > 0.2 else 0.88)
        x0, y0 = cx + math.cos(a) * crushed * 0.75, cy + math.sin(a) * crushed * 0.75 * squash
        direction = math.atan2(math.sin(a) * squash, math.cos(a))
        pts = crack(L, rnd, x0, y0, direction, length, width * rnd.uniform(0.85, 1.15), rnd.uniform(4.5, 8.5) * width,
                    rnd.uniform(0.78, 1.0), 1, 0.1, alpha, 0.22)
        rays.append((math.atan2(math.sin(a), math.cos(a)), pts))
    rays.sort(key=lambda ray: ray[0])
    center = (cx, cy)
    for share, odds in ((0.24, 0.7), (0.45, 0.62), (0.7, 0.48)) if web else ():
        r = radius * share
        for (a1, p1), (a2, p2) in zip(rays, rays[1:] + rays[:1]):
            if rnd.random() > odds:
                continue
            q1, q2 = _at_distance(p1, center, r * rnd.uniform(0.9, 1.1)), _at_distance(p2, center, r * rnd.uniform(0.9, 1.1))
            if not q1 or not q2 or math.dist(q1, q2) > radius * 0.9:
                continue
            mid = _lerp(q1, q2, rnd.uniform(0.4, 0.6))
            out = math.dist(mid, center) or 1.0
            bow = r * rnd.uniform(0.01, 0.07)
            mid = (mid[0] + (mid[0] - cx) / out * bow, mid[1] + (mid[1] - cy) / out * bow)
            # the plane of a ring dips towards the blow
            side = 1 if ((q2[0] - q1[0]) * (cy - q1[1]) - (q2[1] - q1[1]) * (cx - q1[0])) > 0 else -1
            trace(L, rnd, [q1, mid, q2], width * 0.62, rnd.uniform(2.5, 4.5) * width, rnd.uniform(0.6, 0.95), side, alpha)
    # a faint milky bruise in sharp steps, then the crushed ice: white, rough-edged, whiter inwards
    for share, level in ((2.4, 12), (1.7, 18), (1.25, 26)):
        L.polygon(_rough(rnd, cx, cy, crushed * share, squash, 18, 0.16), ICE + (int(level * alpha),))
    for share, level in ((1.0, 118), (0.72, 176), (0.44, 232)):
        L.polygon(_rough(rnd, cx, cy, crushed * share, squash, 15, 0.22), ICE + (int(level * alpha),), 'lines')
    for _ in range(int(9 + crushed)):
        a, r = rnd.uniform(0, 2 * math.pi), crushed * rnd.uniform(0.15, 0.85)
        x, y = cx + math.cos(a) * r, cy + math.sin(a) * r * squash
        s = rnd.uniform(0.3, 0.9) * max(1.0, crushed / 10)
        L.polygon([(x + math.cos(t) * s, y + math.sin(t) * s) for t in (0.3, 2.4, 4.4)], DARK + (int(70 * alpha),), 'lines')
    # chips thrown about it: small sharp splinters with a bright edge
    for _ in range(int(12 + crushed * 0.8)):
        a, r = rnd.uniform(0, 2 * math.pi), crushed * rnd.uniform(1.0, 2.3)
        x, y = cx + math.cos(a) * r, cy + math.sin(a) * r * squash
        s = rnd.uniform(0.9, 2.6) * max(1.0, crushed / 12)
        turn = rnd.uniform(0, 2 * math.pi)
        tri = [(x + math.cos(turn + t) * s * rnd.uniform(0.5, 1.2), y + math.sin(turn + t) * s * rnd.uniform(0.5, 1.2)) for t in (0, 2.0, 4.1)]
        L.polygon(tri, ICE + (int(rnd.randint(70, 150) * alpha),), 'lines')
        L.line(tri[:2], WHITE + (int(220 * alpha),), 0.35)
    # short hairlines out of the crushed edge
    for _ in range(int(16 + crushed)):
        a = rnd.uniform(0, 2 * math.pi)
        x0, y0 = cx + math.cos(a) * crushed * rnd.uniform(0.95, 1.15), cy + math.sin(a) * crushed * rnd.uniform(0.95, 1.15) * squash
        reach = crushed * rnd.uniform(0.35, 1.1)
        trace(L, rnd, [(x0, y0), (x0 + math.cos(a) * reach, y0 + math.sin(a) * reach * squash)], width * 0.38, 0, rnd.uniform(0.45, 0.85), alpha=alpha)
    return rays


def _rough(rnd, cx, cy, r, squash, corners, rough):
    return [(cx + math.cos(k / corners * 2 * math.pi) * r * rnd.uniform(1 - rough, 1 + rough),
             cy + math.sin(k / corners * 2 * math.pi) * r * squash * rnd.uniform(1 - rough, 1 + rough)) for k in range(corners)]


def _ellipse(cx, cy, rx, ry, turn, start=0.0, end=2 * math.pi, steps=40):
    pts = []
    for k in range(steps + 1):
        t = start + (end - start) * k / steps
        x, y = _rot(math.cos(t) * rx, math.sin(t) * ry, turn)
        pts.append((cx + x, cy + y))
    return pts


def bubble(L, rnd, x, y, r, alpha=1.0):
    """Air caught in the ice: a dark round with a bright rim where the light comes from (the upper left) and a speck of light."""
    L.polygon(_ellipse(x, y, r, r, 0, steps=24), DARK + (int(48 * alpha),), 'lines')
    L.line(_ellipse(x, y, r, r, 0, math.pi * 0.95, math.pi * 1.85, 14), ICE + (int(190 * alpha),), max(0.28, r * 0.22))
    L.line(_ellipse(x, y, r, r, 0, math.pi * 0.05, math.pi * 0.75, 10), ICE + (int(70 * alpha),), max(0.22, r * 0.14))
    s = max(0.22, r * 0.28)
    L.polygon(_ellipse(x - r * 0.35, y - r * 0.38, s, s, 0, steps=10), WHITE + (int(235 * alpha),), 'lines')


def chip(L, rnd, x, y, r, turn, alpha=1.0):
    """
    A shell-shaped chip knocked off the surface (a conchoidal scar): an uneven half-moon a little paler than the ice, ripples in it
    following its uneven rim, the rim bright and broken, the dark of the step under it.
    """
    rough = [rnd.uniform(0.82, 1.12) for _ in range(9)]
    def edge(share, start=0.06, end=0.94, steps=30):
        pts = []
        for k in range(steps + 1):
            t = start + (end - start) * k / steps
            wobble = rough[min(8, int(t * 8.999))] * (1 - (t * 8.999 % 1)) + rough[min(8, int(t * 8.999) + 1)] * (t * 8.999 % 1)
            dx, dy = _rot(math.cos(t * math.pi) * r * share * wobble, -math.sin(t * math.pi) * r * 0.74 * share * wobble, turn)
            pts.append((x + dx, y + dy))
        return pts
    rim = edge(1.0)
    L.polygon(rim + [(x, y)], ICE + (int(30 * alpha),))
    for share in (0.3, 0.47, 0.63, 0.8):
        L.line(edge(share, 0.1, 0.9, 22), ICE + (int(rnd.uniform(56, 84) * alpha),), 0.24, 'sheets')
    L.line([(px + 0.35, py + 0.55) for px, py in rim], DARK + (int(96 * alpha),), 0.5)
    L.line(rim, ICE + (int(225 * alpha),), 0.5)


def star(L, rnd, x, y, reach, alpha=1.0):
    """A few cracks out of one point, as ice under strain splits: no crushed ice, each with its own plane."""
    start = rnd.uniform(0, 2 * math.pi)
    count = rnd.randint(4, 6)
    for k in range(count):
        a = start + (k + rnd.uniform(-0.28, 0.28)) * 2 * math.pi / count
        crack(L, rnd, x, y, a, reach * rnd.uniform(0.45, 1.0), rnd.uniform(0.7, 0.95), rnd.uniform(7, 12), rnd.uniform(0.7, 1.0), 1, 0.14, alpha, 0.2)


def tile(seed, alpha):
    """The blocks' ice, 1024 units: deep faint planes, long fractures, a strained star, hairlines, chips, air."""
    rnd = random.Random(seed)
    L = Layers(1024, 1024, 6, wrap=True)
    # deep fracture planes far down: wide, faint, their edges still sharp
    for _ in range(2):
        crack(L, rnd, rnd.uniform(0, 1024), rnd.uniform(0, 1024), rnd.uniform(0, 2 * math.pi), rnd.uniform(180, 300), 0.35, rnd.uniform(30, 46), 0.5, 1, 0.14, alpha * 0.5, 0.1)
    # the long fractures through it
    for _ in range(3):
        crack(L, rnd, rnd.uniform(0, 1024), rnd.uniform(0, 1024), rnd.uniform(0, 2 * math.pi), rnd.uniform(380, 600), rnd.uniform(0.85, 1.15), rnd.uniform(16, 30), rnd.uniform(0.82, 1.0), 0, 0.2, alpha, 0.26)
    # a place under strain: a star of short cracks
    star(L, rnd, rnd.uniform(100, 920), rnd.uniform(100, 920), rnd.uniform(60, 95), alpha * 0.9)
    # hairlines here and there
    for _ in range(14):
        crack(L, rnd, rnd.uniform(0, 1024), rnd.uniform(0, 1024), rnd.uniform(0, 2 * math.pi), rnd.uniform(26, 90), rnd.uniform(0.45, 0.65), rnd.choice((0, 2.5, 3.5, 4.5)), rnd.uniform(0.45, 0.75), 1, 0.22, alpha, 0.15)
    # shell-shaped chips knocked off its surface
    for _ in range(3):
        chip(L, rnd, rnd.uniform(0, 1024), rnd.uniform(0, 1024), rnd.uniform(10, 18), rnd.uniform(0, 2 * math.pi), alpha)
    # air: single bubbles and strings of them rising
    for _ in range(90):
        bubble(L, rnd, rnd.uniform(0, 1024), rnd.uniform(0, 1024), rnd.uniform(0.45, 1.5), alpha * rnd.uniform(0.45, 0.9))
    for _ in range(5):
        x, y = rnd.uniform(0, 1024), rnd.uniform(0, 1024)
        r = rnd.uniform(1.1, 1.9)
        for _ in range(rnd.randint(6, 13)):
            bubble(L, rnd, x, y, r, alpha * 0.85)
            y -= r * rnd.uniform(3.2, 5.5)
            x += rnd.uniform(-1.2, 1.2)
            r = max(0.45, r * rnd.uniform(0.82, 0.98))
    return L.picture((2048, 2048))


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, alpha in (('ice.webp', 0.82), ('ice-faint.webp', 0.42)):
        picture = tile(30112026, alpha)
        path_ = os.path.join(OUT, name)
        picture.save(path_, 'WEBP', quality=90, method=6)
        print(f'{path_}: {picture.width} x {picture.height}, {os.path.getsize(path_) // 1024} KB')


if __name__ == '__main__':
    main()
