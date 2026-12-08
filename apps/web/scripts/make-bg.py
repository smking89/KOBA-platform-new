"""KOBA site background: deep navy and a soft blue glow. The woven texture on top is public/bg/weave.png.

Run from apps/web:  python3 scripts/make-bg.py public/bg/bg-tall.webp 900 1950
                    python3 scripts/make-bg.py public/bg/bg-wide.webp 1920 1080
The glow is one smooth falloff dithered by the texture, so there are no visible rings.
"""
import os, sys
import numpy as np
from PIL import Image, ImageFilter

out = sys.argv[1]
W, H = int(sys.argv[2]), int(sys.argv[3])
rng = np.random.default_rng(7)
y, x = np.mgrid[0:H, 0:W].astype(np.float64)
cx, cy = W * 0.5, H * 0.42
if W > H:
    d2 = ((x - cx) / (W * 0.45)) ** 2 + ((y - cy) / (H * 0.6)) ** 2
else:
    d2 = ((x - cx) / (W * 0.6)) ** 2 + ((y - cy) / (H * 0.32)) ** 2
glow = np.exp(-d2 * 1.4)
edge = np.array([5, 13, 34], float)      # #050d22, the site navy
mid = np.array([15, 34, 82], float)
core = np.array([34, 64, 130], float)
g = glow[..., None]
img = edge + (mid - edge) * np.clip(g * 1.2, 0, 1) + (core - mid) * g ** 2.5

# Faint cloudy light so the glow looks lit.
small = rng.normal(0, 1, (H // 150 + 2, W // 150 + 2))
mott = np.array(Image.fromarray(((small - small.min()) / np.ptp(small) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(120)), float)
mott = (mott - mott.mean()) / (mott.std() + 1e-6)
img *= (1 + 0.02 * mott)[..., None]

# (The woven texture is a separate 1:1 tile, public/bg/weave.png, so it stays crisp.)
grain = rng.normal(0, 1, (H, W))
img += (grain * 1.2)[..., None]  # dither, so the glow has no 8-bit rings
img = np.clip(np.round(img), 0, 255).astype(np.uint8)
Image.fromarray(img, "RGB").save(out, "WEBP", quality=int(os.environ.get("Q", "88")), method=6)
print(out, (W, H), os.path.getsize(out) // 1024, "KB")
