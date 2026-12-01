"""The start intro's background (owner, 01.12.2026: «фон сделай топокарта… побольше, чтобы какой-то рельефности там было, более такой детальный»):
a hill-shaded relief and its contour lines, every fifth one bolder. Usage: python scripts/textures/intro_topo.py build/brand/intro-topo.webp"""
import math, random, sys
from PIL import Image, ImageDraw, ImageFilter

out = sys.argv[1]
random.seed(11)
W, H = 1600, 1000
G = 6  # field cell, px
gw, gh = W // G + 1, H // G + 1

# relief: many hills and ridges of all sizes, a little ripple
hills = [(random.uniform(-100, W + 100), random.uniform(-100, H + 100), random.uniform(60, 340), random.uniform(-.7, 1.2)) for _ in range(46)]
ridges = [(random.uniform(0, W), random.uniform(0, H), random.uniform(0, math.pi), random.uniform(300, 900), random.uniform(40, 90), random.uniform(.3, .8)) for _ in range(7)]
def height(x, y):
    h = 0.0
    for cx, cy, r, a in hills:
        h += a * math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * r * r))
    for cx, cy, ang, length, width, a in ridges:
        dx, dy = x - cx, y - cy
        u = dx * math.cos(ang) + dy * math.sin(ang)
        v = -dx * math.sin(ang) + dy * math.cos(ang)
        h += a * math.exp(-(u * u) / (2 * length * length) - (v * v) / (2 * width * width))
    h += .05 * math.sin(x / 37 + math.sin(y / 53)) + .04 * math.cos(y / 29 + x / 71)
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
shade = shade.resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(2))

base = Image.new('RGB', (W, H), (16, 22, 19))
tint = Image.new('RGB', (W, H), (40, 52, 36))
img = Image.composite(tint, base, shade.point(lambda v: max(0, min(255, int((v - 100) * 1.4)))))

# contours, drawn at twice the size and scaled down for smooth lines
S = 2
lines = Image.new('RGBA', (W * S, H * S), (0, 0, 0, 0))
draw = ImageDraw.Draw(lines)
levels = 44
for k in range(1, levels):
    level = lo + (hi - lo) * k / levels
    bold = k % 5 == 0
    colour = (185, 200, 128, 150 if bold else 70)
    width = 3 if bold else 2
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
                    pts.append(((x0 + (x1 - x0) * t) * G * S, (y0 + (y1 - y0) * t) * G * S))
            if len(pts) == 2:
                draw.line(pts, fill=colour, width=width)
            elif len(pts) == 4:
                draw.line(pts[:2], fill=colour, width=width); draw.line(pts[2:], fill=colour, width=width)
lines = lines.resize((W, H), Image.LANCZOS)
img.paste(lines, (0, 0), lines)

# a map grid every 160 px, faint
grid = ImageDraw.Draw(img, 'RGBA')
for x in range(0, W, 160): grid.line([(x, 0), (x, H)], fill=(169, 185, 115, 18), width=1)
for y in range(0, H, 160): grid.line([(0, y), (W, y)], fill=(169, 185, 115, 18), width=1)
img.save(out, 'WEBP', quality=60, method=6)
print('ok', out)
