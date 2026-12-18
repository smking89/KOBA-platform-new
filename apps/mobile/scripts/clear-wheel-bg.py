"""Takes the dark square out from behind the spin wheel art (assets/wheel/spin-*.png and spin-*.gif).

The wheel files come from the bot's wheel generator with an opaque dark background (#12151f), which showed as a
black box on the KOBA spin and Astro screens. PNG stills get real soft alpha; GIFs get 1-bit transparency, with
their anti-aliased rim blended onto the spin screen's purple so no dark fringe shows. Safe to run again.
Usage: python3 scripts/clear-wheel-bg.py  (from apps/mobile)
"""
import glob
import numpy as np
from PIL import Image

BG = np.array([18, 21, 31], dtype=np.float32)
SCREEN = np.array([30, 22, 88], dtype=np.float32)  # spin screen purple behind the wheel


def alpha_of(rgb):
    d = np.sqrt(((rgb - BG) ** 2).sum(-1))
    a = np.clip((d - 16) / 34, 0, 1)
    # The hub in the middle is the same dark colour: keep it solid.
    h, w = a.shape
    yy, xx = np.mgrid[0:h, 0:w]
    a[(xx - w / 2) ** 2 + (yy - h / 2) ** 2 < (0.1 * w) ** 2] = 1
    return a


def unmix(rgb, a):
    a3 = np.maximum(a, 1e-3)[..., None]
    return np.clip(BG + (rgb - BG) / a3, 0, 255)


for path in sorted(glob.glob("assets/wheel/spin-*.png")):
    im = np.asarray(Image.open(path).convert("RGBA")).astype(np.float32)
    if (im[..., 3] < 255).any():
        continue  # already done
    rgb = im[..., :3]
    a = alpha_of(rgb)
    out = np.dstack([unmix(rgb, a), a * 255]).astype(np.uint8)
    Image.fromarray(out, "RGBA").save(path, optimize=True)
    print("png", path)

for path in sorted(glob.glob("assets/wheel/spin-*.gif")):
    src = Image.open(path)
    if src.info.get("transparency") is not None:
        continue
    frames, durs = [], []
    for i in range(src.n_frames):
        src.seek(i)
        durs.append(src.info.get("duration", 60))
        rgb = np.asarray(src.convert("RGB")).astype(np.float32)
        a = alpha_of(rgb)
        col = unmix(rgb, a) * a[..., None] + SCREEN * (1 - a[..., None])
        pal = Image.fromarray(col.astype(np.uint8), "RGB").quantize(255, dither=Image.Dither.NONE)
        idx = np.asarray(pal).copy()
        idx[a < 0.35] = 255
        p = pal.getpalette()[: 255 * 3] + [0, 0, 0]
        f = Image.fromarray(idx.astype(np.uint8), "P")
        f.putpalette(p)
        f.info["transparency"] = 255
        frames.append(f)
    loop = src.info.get("loop")
    kw = {"loop": loop} if loop is not None else {}
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=durs, disposal=2, transparency=255, optimize=False, **kw)
    print("gif", path)
