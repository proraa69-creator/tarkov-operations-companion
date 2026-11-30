"""
The ice screw driven into the ice near the ice axe of «Лёд», a carabiner hanging on it (owner, 27.11.2026: «кронштейны, которые
вкручивают в лед… и туда вешают карабин… недалеко от ледоруба есть вкрученный кронштейн в лед с висящим карабином. Карабин должен
быть отдельно… он на него мышкой провел, он шевелится чуть-чуть»; 28.11.2026: real steel, a thick steel carabiner of climbing gear
with a locking sleeve). Not in the game: drawn here, in 3D (scripts/textures/
ice-axe-front/gear.html, the same eye and light as the axe) — the screw with its shadow, the carabiner alone — then laid on a few
cracks like the axe's (ice_axe_front.py), cropped, scaled; prints where the carabiner hangs from in both pictures.

  python scripts/textures/ice_screw.py <screw.png> <shadow.png> <biner.png> <ice x> <ice y> <pivot x> <pivot y> [out dir]
"""
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ice_axe_front import broken_ice  # noqa: E402

SCALE = 0.42


def crop(picture, pad=6):
    alpha = np.array(picture.split()[3])
    rows = np.where(alpha.max(axis=1) > 8)[0]
    cols = np.where(alpha.max(axis=0) > 8)[0]
    box = (max(0, cols[0] - pad), max(0, rows[0] - pad), min(alpha.shape[1], cols[-1] + pad + 1), min(alpha.shape[0], rows[-1] + pad + 1))
    return picture.crop(box), box


def main():
    screw_path, shadow_path, biner_path = sys.argv[1:4]
    ice = (float(sys.argv[4]), float(sys.argv[5]))
    pivot = (float(sys.argv[6]), float(sys.argv[7]))
    out = sys.argv[8] if len(sys.argv) > 8 else 'src/assets/textures/winter'
    screw = Image.open(screw_path).convert('RGBA')
    picture = broken_ice(screw.size, ice, None, seed=5, scale=0.38)
    picture.alpha_composite(Image.open(shadow_path).convert('RGBA'))
    picture.alpha_composite(screw)
    picture, box = crop(picture)
    picture = picture.resize((round(picture.width * SCALE), round(picture.height * SCALE)), Image.LANCZOS)
    picture.save(f'{out}/ice-screw.webp', 'WEBP', quality=92, method=6)
    biner, bbox = crop(Image.open(biner_path).convert('RGBA'), 3)
    biner = biner.resize((round(biner.width * SCALE), round(biner.height * SCALE)), Image.LANCZOS)
    biner.save(f'{out}/carabiner.webp', 'WEBP', quality=92, method=6)
    print(f'ice-screw.webp {picture.width} x {picture.height}; the carabiner hangs from {round((pivot[0] - box[0]) * SCALE, 1)}, {round((pivot[1] - box[1]) * SCALE, 1)}')
    print(f'carabiner.webp {biner.width} x {biner.height}; it hangs from {round((pivot[0] - bbox[0]) * SCALE, 1)}, {round((pivot[1] - bbox[1]) * SCALE, 1)}')
    print(f'the ice point in ice-screw.webp: {round((ice[0] - box[0]) * SCALE, 1)}, {round((ice[1] - box[1]) * SCALE, 1)}')


if __name__ == '__main__':
    main()
