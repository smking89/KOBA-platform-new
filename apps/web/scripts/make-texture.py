"""A small seamless woven tile laid over the site background at 1:1 pixels, so the weave stays crisp on any screen.

Run from apps/web:  python3 scripts/make-texture.py public/bg/weave.png
"""
import os, sys
import numpy as np
from PIL import Image

out = sys.argv[1]
N = 60  # tile size; a multiple of the 6 px weave and 4 px blocks... (60 = lcm-friendly) so it repeats seamlessly
rng = np.random.default_rng(11)
y, x = np.mgrid[0:N, 0:N].astype(np.float64)
# Twill: diagonal ribs; alternate 6x6 blocks switch direction, like woven cloth.
up = np.sin((x + y) * 2 * np.pi / 6)
down = np.sin((x - y) * 2 * np.pi / 6)
block = ((np.floor(x / 6) + np.floor(y / 6)) % 2) == 0
weave = np.where(block, up, down * 0.85)
grain = rng.normal(0, 0.45, (N, N))
v = np.clip(weave + grain, -1.6, 1.6) / 1.6  # -1..1
# Light threads: white at low alpha; shadows: navy-black at low alpha.
rgba = np.zeros((N, N, 4), np.uint8)
light = v > 0
rgba[..., :3] = np.where(light[..., None], [235, 242, 255], [0, 4, 16])
rgba[..., 3] = np.round(np.abs(v) * np.where(light, 16, 30)).astype(np.uint8)
Image.fromarray(rgba, "RGBA").save(out, optimize=True)
print(out, os.path.getsize(out), "bytes")
