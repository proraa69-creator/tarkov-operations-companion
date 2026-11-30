"""
The Red Rebel's own maps in the form three.js reads (render.html with `pbr`; owner, 28.11.2026: «текстуры ледоруба… реалистичные
текстуры должны быть»). Written into the render's work folder next to the game's maps, never into the repository.

  python maps.py <work folder>

- weapon_dmm_rebel_adze_axe_LOD0_nrm_rgb.png: the game's normal map is Unity's packed one (R = 1, X in alpha, Y in green); read
  as plain RGB it bent every normal hard to one side and the metal lost its relief. Here X, Y and the Z they leave, as RGB.
- weapon_dmm_rebel_adze_axe_LOD0_orm.png: green = roughness (1 − the game's gloss), blue = metalness from the albedo's alpha
  (the game's metal mask: steel and the anodised handle are metal, the rubber grip is not), red = 1 (no occlusion).
"""
import os
import sys

import numpy as np
from PIL import Image

work = sys.argv[1]
base = os.path.join(work, 'weapon_dmm_rebel_adze_axe_LOD0')

nrm = np.asarray(Image.open(base + '_nrm.png').convert('RGBA')).astype(np.float32) / 255
x = nrm[:, :, 3] * 2 - 1
y = nrm[:, :, 1] * 2 - 1
z = np.sqrt(np.clip(1 - x * x - y * y, 0, 1))
rgb = (np.stack([x, y, z], axis=2) + 1) / 2
Image.fromarray(np.round(rgb * 255).astype(np.uint8), 'RGB').save(base + '_nrm_rgb.png')

gloss = np.asarray(Image.open(base + '_gloss.png').convert('L')).astype(np.float32) / 255
mask = np.asarray(Image.open(base + '_diff.png').convert('RGBA')).astype(np.float32)[:, :, 3] / 255
# the mask runs from ~0 (rubber) to ~1 (bare steel): stretched a little so the anodised handle reads as metal too
metal = np.clip((mask - 0.08) / 0.45, 0, 1)
rough = np.clip(1 - gloss, 0.08, 1)
orm = np.stack([np.ones_like(rough), rough, metal], axis=2)
Image.fromarray(np.round(orm * 255).astype(np.uint8), 'RGB').save(base + '_orm.png')
print('normal: x', round(float(np.abs(x).mean()), 3), 'y', round(float(np.abs(y).mean()), 3), '· roughness', round(float(rough.mean()), 3), '· metal', round(float(metal.mean()), 3))
