"""The start intro's background (owner, 01.12.2026: «фон сделай топокарта… побольше, чтобы какой-то рельефности там было, более такой детальный»):
a hill-shaded relief and its contour lines, every fourth one bolder; then «менее детальный… какие-то элементы туда добавить»: fewer and
broader hills, and a map's own marks — the grid with its numbers, spot heights, a dashed road, a river, a scale and a compass. Usage: python scripts/textures/intro_topo.py build/brand/intro-topo.webp"""
import math, random, sys
from PIL import Image, ImageDraw, ImageFilter

out = sys.argv[1]
random.seed(11)
W, H = 1600, 1000
# drawn in those units, saved Z times bigger (owner, 01.12.2026: «качество интро ужасное»: sharp on a 2560 px screen)
Z = 2.4
ZW, ZH = round(W * Z), round(H * Z)
G = 6  # field cell, px
gw, gh = W // G + 1, H // G + 1

# relief: many hills and ridges of all sizes, a little ripple
hills = [(random.uniform(-100, W + 100), random.uniform(-100, H + 100), random.uniform(150, 420), random.uniform(-.6, 1.2)) for _ in range(18)]
ridges = [(random.uniform(0, W), random.uniform(0, H), random.uniform(0, math.pi), random.uniform(300, 900), random.uniform(40, 90), random.uniform(.3, .8)) for _ in range(4)]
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

# hill shade (light from the north-west), very dark
shade = Image.new('L', (gw, gh))
px = shade.load()
for j in range(gh):
    for i in range(gw):
        dzdx = (field[j][min(i + 1, gw - 1)] - field[j][max(i - 1, 0)]) * 9
        dzdy = (field[min(j + 1, gh - 1)][i] - field[max(j - 1, 0)][i]) * 9
        light = (-dzdx * -0.7 + -dzdy * -0.7 + 1) / math.sqrt(dzdx * dzdx + dzdy * dzdy + 1)
        px[i, j] = max(0, min(255, int(128 + light * 70)))
shade = shade.resize((ZW, ZH), Image.BICUBIC).filter(ImageFilter.GaussianBlur(2 * Z))

base = Image.new('RGB', (ZW, ZH), (16, 22, 19))
tint = Image.new('RGB', (ZW, ZH), (40, 52, 36))
img = Image.composite(tint, base, shade.point(lambda v: max(0, min(255, int((v - 100) * 1.4)))))

# contours, drawn at twice the size and scaled down for smooth lines
S = 2
lines = Image.new('RGBA', (ZW * S, ZH * S), (0, 0, 0, 0))
draw = ImageDraw.Draw(lines)
levels = 20
for k in range(1, levels):
    level = lo + (hi - lo) * k / levels
    bold = k % 4 == 0
    colour = (185, 200, 128, 150 if bold else 70)
    width = round((3 if bold else 2) * Z)
    for j in range(gh - 1):
        for i in range(gw - 1):
            c = [field[j][i], field[j][i + 1], field[j + 1][i + 1], field[j + 1][i]]
            corners = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            pts = []
            for e in range(4):
                a, b = c[e], c[(e + 1) % 4]
                if (a < level) != (b < level):
                    t = (level - a) / (b - a)
                    (x0, y0), (x1, y1) = corners[e], corners[(e + 1) % 4]
                    pts.append(((x0 + (x1 - x0) * t) * G * S * Z, (y0 + (y1 - y0) * t) * G * S * Z))
            if len(pts) == 2:
                draw.line(pts, fill=colour, width=width)
            elif len(pts) == 4:
                draw.line(pts[:2], fill=colour, width=width); draw.line(pts[2:], fill=colour, width=width)
lines = lines.resize((ZW, ZH), Image.LANCZOS)
img.paste(lines, (0, 0), lines)

# the map's own marks, quiet, kept off the middle where the logo stands
from PIL import ImageFont
ink = (176, 190, 128)
class Scaled:
    """ImageDraw in the design's units, drawing Z times bigger."""
    def __init__(self, draw): self.d = draw
    def _p(self, pts): return [(x * Z, y * Z) for x, y in pts]
    def line(self, pts, fill, width=1, joint=None): self.d.line(self._p(pts), fill=fill, width=max(1, round(width * Z)), joint=joint)
    def text(self, xy, text, font, fill): self.d.text((xy[0] * Z, xy[1] * Z), text, font=font, fill=fill)
    def polygon(self, pts, fill): self.d.polygon(self._p(pts), fill=fill)
    def ellipse(self, box, outline, width=1): self.d.ellipse([c * Z for c in box], outline=outline, width=max(1, round(width * Z)))
mark = Scaled(ImageDraw.Draw(img, 'RGBA'))
def font(size, bold=False):
    for name in (('bahnschrift.ttf', 'arialbd.ttf') if bold else ('bahnschrift.ttf', 'arial.ttf')):
        try: return ImageFont.truetype('C:/Windows/Fonts/' + name, round(size * Z))
        except OSError: pass
    return ImageFont.load_default()
small, label = font(15), font(17, True)
# the grid every 200 px, its numbers along the top and the left edge
for k, x in enumerate(range(0, W, 200)):
    mark.line([(x, 0), (x, H)], fill=ink + (22,), width=1)
    if k: mark.text((x + 6, 8), f'{41 + k:02d}', font=small, fill=ink + (90,))  # not over the rows' first number
for k, y in enumerate(range(0, H, 200)):
    mark.line([(0, y), (W, y)], fill=ink + (22,), width=1)
    mark.text((8, y + 6), f'{68 - k:02d}', font=small, fill=ink + (90,))
middle = lambda x, y: abs(x - W / 2) < 330 and abs(y - H / 2) < 190
# a river: a soft line along a valley, and a dashed road over the hills
river = [(-20, 760), (180, 700), (360, 735), (520, 820), (700, 860), (900, 900), (1100, 960), (1300, 1020)]
mark.line(river, fill=(120, 150, 160, 70), width=3, joint='curve')
road = [(1620, 120), (1420, 190), (1250, 300), (1180, 420), (1240, 560), (1380, 660), (1520, 760), (1640, 800)]
for (x0, y0), (x1, y1) in zip(road, road[1:]):
    steps = int(math.hypot(x1 - x0, y1 - y0) / 14)
    for i in range(0, steps, 2):
        a, c = i / steps, min(1, (i + 1) / steps)
        mark.line([(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a), (x0 + (x1 - x0) * c, y0 + (y1 - y0) * c)], fill=(214, 170, 90, 85), width=2)
# spot heights on the highest tops, apart from each other
tops = []
for j in range(2, gh - 2):
    for i in range(2, gw - 2):
        v = field[j][i]
        if all(v >= field[j + dj][i + di] for dj in (-2, -1, 0, 1, 2) for di in (-2, -1, 0, 1, 2)):
            tops.append((v, i * G, j * G))
tops.sort(reverse=True)
placed = []
for v, x, y in tops:
    if middle(x, y) or x < 60 or y < 50 or x > W - 120 or y > H - 60 or any(math.hypot(x - px, y - py) < 260 for px, py in placed): continue
    placed.append((x, y))
    mark.polygon([(x, y - 6), (x - 6, y + 5), (x + 6, y + 5)], fill=ink + (120,))
    mark.text((x + 9, y - 9), f'{150 + (v - lo) / (hi - lo) * 140:.1f}', font=small, fill=ink + (110,))
    if len(placed) == 6: break
# a scale at the bottom left and a compass at the bottom right
sx, sy = 60, H - 56
mark.line([(sx, sy), (sx + 200, sy)], fill=ink + (110,), width=2)
for t in range(0, 201, 50): mark.line([(sx + t, sy - (8 if t % 100 == 0 else 5)), (sx + t, sy)], fill=ink + (110,), width=2)
mark.text((sx, sy + 6), '0', font=small, fill=ink + (110,)); mark.text((sx + 172, sy + 6), '500 м', font=small, fill=ink + (110,))
cx, cy, r = W - 92, H - 100, 44
mark.ellipse([cx - r, cy - r, cx + r, cy + r], outline=ink + (70,), width=2)
mark.ellipse([cx - r + 10, cy - r + 10, cx + r - 10, cy + r - 10], outline=ink + (40,), width=1)
mark.polygon([(cx, cy - r - 10), (cx - 9, cy), (cx, cy - 6), (cx + 9, cy)], fill=ink + (150,))
mark.polygon([(cx, cy + r - 6), (cx - 9, cy), (cx, cy + 6), (cx + 9, cy)], fill=ink + (60,))
mark.text((cx - 6, cy - r - 34), 'С', font=label, fill=ink + (150,))
img.save(out, 'WEBP', quality=90, method=6)
print('ok', out)
