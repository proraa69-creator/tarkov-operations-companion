"""The topographic map behind the start intro and the whole site (owner, 01.12.2026: «фон сделай топокарта… побольше, чтобы какой-то
рельефности там было, более такой детальный»; then «менее детальный… какие-то элементы туда добавить»; 02.12.2026: «должна быть не такой
растянутой… масштаб не такой увеличенный… идеального качества, 8К… И сделай на сайте фон тоже, топокарту вот эту, чтобы она везде была»).

A vector picture, sharp on any screen: the contour lines (every fourth one bolder), the grid with its numbers, spot heights, a dashed road,
a river, a scale and a compass, over a soft hill shading (the only raster in it, blurred by nature). Twice the ground of the first map,
so each hill is smaller on the screen; the lines keep one pixel whatever the picture's scale (non-scaling strokes).

Usage: python scripts/textures/intro_topo.py build/brand/intro-topo.svg, then copy it to website/public/brand/topo.svg (the site's ground)."""
import base64, io, math, random, sys
from PIL import Image, ImageFilter

out = sys.argv[1]
random.seed(11)
W, H = 2560, 1600
G = 6  # field cell, units
gw, gh = W // G + 1, H // G + 1
INK = '#b0be80'

# relief: hills and ridges of all sizes (as many for the area as on the first map), a little ripple
hills = [(random.uniform(-100, W + 100), random.uniform(-100, H + 100), random.uniform(120, 340), random.uniform(-.6, 1.2)) for _ in range(52)]
ridges = [(random.uniform(0, W), random.uniform(0, H), random.uniform(0, math.pi), random.uniform(240, 720), random.uniform(32, 72), random.uniform(.3, .8)) for _ in range(10)]
def height(x, y):
    h = 0.0
    for cx, cy, r, a in hills:
        h += a * math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * r * r))
    for cx, cy, ang, length, width, a in ridges:
        dx, dy = x - cx, y - cy
        u = dx * math.cos(ang) + dy * math.sin(ang)
        v = -dx * math.sin(ang) + dy * math.cos(ang)
        h += a * math.exp(-(u * u) / (2 * length * length) - (v * v) / (2 * width * width))
    h += .02 * math.sin(x / 61 + math.sin(y / 83))
    return h
field = [[height(i * G, j * G) for i in range(gw)] for j in range(gh)]
lo = min(min(r) for r in field); hi = max(max(r) for r in field)

# the hill shading (light from the north-west), very dark: a small picture, smoothly enlarged
shade = Image.new('L', (gw, gh))
px = shade.load()
for j in range(gh):
    for i in range(gw):
        dzdx = (field[j][min(i + 1, gw - 1)] - field[j][max(i - 1, 0)]) * 9
        dzdy = (field[min(j + 1, gh - 1)][i] - field[max(j - 1, 0)][i]) * 9
        light = (-dzdx * -0.7 + -dzdy * -0.7 + 1) / math.sqrt(dzdx * dzdx + dzdy * dzdy + 1)
        px[i, j] = max(0, min(255, int(128 + light * 70)))
SW, SH = 1280, 800
shade = shade.resize((SW, SH), Image.BICUBIC).filter(ImageFilter.GaussianBlur(1.2))
base = Image.new('RGB', (SW, SH), (16, 22, 19))
tint = Image.new('RGB', (SW, SH), (40, 52, 36))
ground = Image.composite(tint, base, shade.point(lambda v: max(0, min(255, int((v - 100) * 1.4)))))
buffer = io.BytesIO()
ground.save(buffer, 'WEBP', quality=72, method=6)
ground_url = 'data:image/webp;base64,' + base64.b64encode(buffer.getvalue()).decode()

# contours: marching squares, the pieces joined into lines and thinned (Douglas–Peucker)
def contour(level):
    segments = []
    for j in range(gh - 1):
        row, below = field[j], field[j + 1]
        for i in range(gw - 1):
            c = (row[i], row[i + 1], below[i + 1], below[i])
            if (c[0] < level) == (c[1] < level) == (c[2] < level) == (c[3] < level):
                continue
            corners = ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))
            pts = []
            for e in range(4):
                a, b = c[e], c[(e + 1) % 4]
                if (a < level) != (b < level):
                    t = (level - a) / (b - a)
                    (x0, y0), (x1, y1) = corners[e], corners[(e + 1) % 4]
                    pts.append((round((x0 + (x1 - x0) * t) * G, 2), round((y0 + (y1 - y0) * t) * G, 2)))
            if len(pts) == 2:
                segments.append((pts[0], pts[1]))
            elif len(pts) == 4:
                segments.append((pts[0], pts[1])); segments.append((pts[2], pts[3]))
    # join the pieces end to end
    ends = {}
    for k, (a, b) in enumerate(segments):
        ends.setdefault(a, []).append(k); ends.setdefault(b, []).append(k)
    used = [False] * len(segments)
    lines = []
    for k in range(len(segments)):
        if used[k]:
            continue
        used[k] = True
        line = [segments[k][0], segments[k][1]]
        for forward in (True, False):
            while True:
                tip = line[-1] if forward else line[0]
                nxt = next((m for m in ends.get(tip, []) if not used[m]), None)
                if nxt is None:
                    break
                used[nxt] = True
                a, b = segments[nxt]
                point = b if a == tip else a
                if forward: line.append(point)
                else: line.insert(0, point)
        lines.append(line)
    return lines

def simplify(points, tolerance=0.7):
    if len(points) < 3:
        return points
    (x0, y0), (x1, y1) = points[0], points[-1]
    dx, dy = x1 - x0, y1 - y0
    length = math.hypot(dx, dy) or 1e-9
    far, index = 0.0, 0
    for k in range(1, len(points) - 1):
        x, y = points[k]
        d = abs(dy * (x - x0) - dx * (y - y0)) / length if math.hypot(dx, dy) > 1e-9 else math.hypot(x - x0, y - y0)
        if d > far:
            far, index = d, k
    if far <= tolerance:
        return [points[0], points[-1]]
    return simplify(points[:index + 1], tolerance)[:-1] + simplify(points[index:], tolerance)

def path(lines):
    out = []
    for line in lines:
        pts = simplify(line)
        if len(pts) < 2:
            continue
        out.append('M' + 'L'.join(f'{x:.1f} {y:.1f}'.replace('.0 ', ' ').replace('.0L', 'L') for x, y in pts))
    return ''.join(out)

levels = 20
thin, bold = [], []
for k in range(1, levels):
    (bold if k % 4 == 0 else thin).extend(contour(lo + (hi - lo) * k / levels))

# the map's own marks, quiet, kept off the middle where the logo stands
middle = lambda x, y: abs(x - W / 2) < 430 and abs(y - H / 2) < 250
marks = []
for k, x in enumerate(range(0, W, 200)):
    marks.append(f'<path d="M{x} 0V{H}" stroke="{INK}" stroke-opacity=".09"/>')
    if k: marks.append(f'<text x="{x + 7}" y="22" class="t">{41 + k:02d}</text>')
for k, y in enumerate(range(0, H, 200)):
    marks.append(f'<path d="M0 {y}H{W}" stroke="{INK}" stroke-opacity=".09"/>')
    marks.append(f'<text x="9" y="{y + 22}" class="t">{68 - k:02d}</text>')
river = [(-20, 1180), (220, 1110), (460, 1150), (700, 1260), (940, 1300), (1200, 1350), (1460, 1420), (1700, 1520), (1900, 1620)]
def smooth(points):
    """A line through the points' middles, bent at each point (a hand-drawn line, not a ruler's)."""
    mids = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(points, points[1:])]
    return f'M{points[0][0]} {points[0][1]}L{mids[0][0]} {mids[0][1]}' + ''.join(f'Q{p[0]} {p[1]} {m[0]} {m[1]}' for p, m in zip(points[1:-1], mids[1:])) + f'L{points[-1][0]} {points[-1][1]}'
marks.append(f'<path d="{smooth(river)}" stroke="#78969f" stroke-opacity=".32" stroke-width="2.4" stroke-linejoin="round"/>')
road = [(2580, 160), (2300, 260), (2060, 420), (1960, 600), (2040, 800), (2220, 950), (2400, 1090), (2580, 1150)]
marks.append(f'<path d="{smooth(road)}" stroke="#d6aa5a" stroke-opacity=".36" stroke-width="1.6" stroke-dasharray="14 14"/>')
tops = []
for j in range(2, gh - 2):
    for i in range(2, gw - 2):
        v = field[j][i]
        if all(v >= field[j + dj][i + di] for dj in (-2, -1, 0, 1, 2) for di in (-2, -1, 0, 1, 2)):
            tops.append((v, i * G, j * G))
tops.sort(reverse=True)
placed = []
for v, x, y in tops:
    if middle(x, y) or x < 60 or y < 60 or x > W - 140 or y > H - 70 or any(math.hypot(x - a, y - b) < 300 for a, b in placed): continue
    placed.append((x, y))
    marks.append(f'<path d="M{x} {y - 6}L{x - 6} {y + 5}L{x + 6} {y + 5}Z" fill="{INK}" fill-opacity=".47"/>')
    marks.append(f'<text x="{x + 10}" y="{y + 5}" class="t">{150 + (v - lo) / (hi - lo) * 140:.1f}</text>')
    if len(placed) == 12: break
sx, sy = 60, H - 56
marks.append(f'<path d="M{sx} {sy}H{sx + 200}' + ''.join(f'M{sx + t} {sy - (8 if t % 100 == 0 else 5)}V{sy}' for t in range(0, 201, 50)) + f'" stroke="{INK}" stroke-opacity=".43" stroke-width="1.6"/>')
marks.append(f'<text x="{sx}" y="{sy + 20}" class="t">0</text><text x="{sx + 168}" y="{sy + 20}" class="t">500 м</text>')
cx, cy, r = W - 92, H - 100, 44
marks.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" stroke="{INK}" stroke-opacity=".27" stroke-width="1.6"/><circle cx="{cx}" cy="{cy}" r="{r - 10}" stroke="{INK}" stroke-opacity=".16"/>')
marks.append(f'<path d="M{cx} {cy - r - 10}L{cx - 9} {cy}L{cx} {cy - 6}L{cx + 9} {cy}Z" fill="{INK}" fill-opacity=".59"/><path d="M{cx} {cy + r - 6}L{cx - 9} {cy}L{cx} {cy + 6}L{cx + 9} {cy}Z" fill="{INK}" fill-opacity=".24"/>')
marks.append(f'<text x="{cx - 6}" y="{cy - r - 16}" class="t c">С</text>')

svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice">'
       f'<style>path,circle{{fill:none;vector-effect:non-scaling-stroke}}.t{{font:500 15px Bahnschrift,"DIN Alternate","Arial Narrow",Arial,sans-serif;fill:{INK};fill-opacity:.4}}.c{{font-size:17px;font-weight:700;fill-opacity:.6}}</style>'
       f'<image href="{ground_url}" width="{W}" height="{H}" preserveAspectRatio="none"/>'
       f'<path d="{path(thin)}" stroke="#b9c880" stroke-opacity=".28" stroke-width="1"/>'
       f'<path d="{path(bold)}" stroke="#b9c880" stroke-opacity=".56" stroke-width="1.5"/>'
       + ''.join(marks) + '</svg>')
svg = svg.replace('<path d="M', '<path d="M')
open(out, 'w', encoding='utf8').write(svg)
print('ok', out, len(svg), 'characters')
