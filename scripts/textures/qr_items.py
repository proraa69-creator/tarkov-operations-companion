"""The game's items that rain down a QR code while it loads (owner, 02.12.2026: «вместо цифр и букв у нас будут предметы из Таркова…
биткоины, лидиксы, тушенки, самогонки. Все дорогие предметы, которые имеют одну-две ячейки. Если две ячейки… под одну ячейку»).
Their pictures without the inventory square (assets.tarkov.dev «-base-image»), each fitted into one square cell, in one sprite.

Usage: python scripts/textures/qr_items.py <download dir> src/assets/qr-items.webp"""
import io, os, sys, urllib.request
from PIL import Image

# dear things of one or two cells: bitcoin, LEDX, stew, moonshine, valuables, meds, electronics, folders, figurines, the New Year's
ITEMS = [
    '59faff1d86f7746c51718c9c', '5c0530ee86f774697952d952', '57347da92459774491567cf5', '57347d7224597744596b4e72',
    '5d1b376e86f774252519444e', '59faf7ca86f7740dbe19f6c2', '5d235a5986f77443f6329bc6', '5734758f24597738025ee253',
    '57347ca924597744596b4e71', '5c12620d86f7743f8b198b72', '5c12613b86f7743bbe2c3f76', '5c052e6986f7746b207bc3c9',
    '5e2aedd986f7746d404f3aa4', '5c05300686f7746dce784e5d', '637b620db7afa97bfc3d7009', '5751a89d24597722aa0e8db0',
    '5c0e531d86f7747fa23f4d42', '5c0e534186f7747fa1419867', '5ed51652f6c34d2cc26336a1', '61bf7c024770ee6f9c6b8b53',
    '6389c8c5dbfd5e4b95197e6b', '679b992329acd1f2f60985a5', '66572b8d80b1cd4b6a67847f', '66572c82ad599021091c6118',
    '66572cbdad599021091c611a', '66572be36a723f7f005a066e', '655c67ab0d37ca5135388f4b', '6638a5474e92f038531e210e',
    '67586b7e49c2fa592e0d8ed9', '6937ed118715e9fd1b0f286d', '67586c61a0c49554ed0bb4a8', '69bb4203f94327bc0f0230cd',
    '69bb424e99f3fda8f107247d', '699f09de81a6c812900a77b7', '5af0548586f7743a532b7e99', '6389c92d52123d5dd17f8876',
]
CELL = 64
download, out = sys.argv[1], sys.argv[2]
os.makedirs(download, exist_ok=True)
pictures = []
for item in ITEMS:
    path = os.path.join(download, f'{item}-base-image.webp')
    if not os.path.exists(path):
        request = urllib.request.Request(f'https://assets.tarkov.dev/{item}-base-image.webp', headers={'User-Agent': 'raidos-build'})
        with urllib.request.urlopen(request, timeout=30) as response, open(path, 'wb') as file:
            file.write(response.read())
    picture = Image.open(path).convert('RGBA')
    picture = picture.crop(picture.getbbox() or (0, 0, *picture.size))
    # one cell: a two-cell item is fitted into one square, as the owner asked
    scale = (CELL - 6) / max(picture.size)
    picture = picture.resize((max(1, round(picture.width * scale)), max(1, round(picture.height * scale))), Image.LANCZOS)
    cell = Image.new('RGBA', (CELL, CELL), (0, 0, 0, 0))
    cell.alpha_composite(picture, ((CELL - picture.width) // 2, (CELL - picture.height) // 2))
    pictures.append(cell)
sprite = Image.new('RGBA', (CELL * len(pictures), CELL), (0, 0, 0, 0))
for index, cell in enumerate(pictures):
    sprite.alpha_composite(cell, (index * CELL, 0))
sprite.save(out, 'WEBP', quality=88, alpha_quality=100, method=6)
print('ok', out, len(pictures), 'items', os.path.getsize(out), 'bytes')
