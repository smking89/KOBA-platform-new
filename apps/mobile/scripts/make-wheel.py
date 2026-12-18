"""Builds the KOBA spin wheel (assets/wheel/spin-N.png stills and spin-N.gif spins) from koba's wheel kit
(GUI Super Casual Roulette, LuckSpin.psd) and prize icons from the Mobile Daily Rewards pack.
The packs are licensed for use in the app but not to be shared as raw files, so they are NOT in this repo:
point KOBA_ASSETS at a folder holding roulette/LuckSpin.psd and rewards/*.png (koba keeps them privately).
Pocket order = core/src/astro.ts WHEEL (clockwise from the top). spin-N ends with pocket N under the pointer.
Usage (from apps/mobile): KOBA_ASSETS=/path/to/koba-assets python3 scripts/make-wheel.py
"""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from psd_tools import PSDImage

SRC = os.environ.get("KOBA_ASSETS") or sys.exit("Set KOBA_ASSETS")
OUT = os.environ.get("OUT", "assets/wheel")
FONT = os.environ.get("FONT", "node_modules/@expo-google-fonts/lilita-one/400Regular/LilitaOne_400Regular.ttf")
R = f"{SRC}/rewards/"
POCKETS = [  # label, icon
    ("25", "mobile_currency_sun_coin_08"),
    ("BOOST", "mobile_currency_energy_bolt_03"),
    ("50", "mobile_currency_sun_coin_08"),
    ("LOOK", "mobile_chest_gift_box_06"),
    ("100", "mobile_currency_star_token_01"),
    ("SHIELD", "mobile_streak_badge_shield_06"),
    ("25", "mobile_currency_sun_coin_08"),
    ("250", "mobile_currency_prism_gem_02"),
]
psd = PSDImage.open(f"{SRC}/roulette/LuckSpin.psd")
spin = next(l for l in psd if l.name == "spin")
groups = {l.name: l for l in spin}
CX, CY = 540, 1188  # wheel centre on the PSD canvas
BOX = (CX - 470, CY - 470, CX + 470, CY + 470)  # 940 px square, room for the rim and the pointer frame


def comp(layer):
    return layer.composite(viewport=(0, 0, psd.width, psd.height)).convert("RGBA").crop(BOX)


rim = comp(groups["outline"])
disc = comp(groups["bg"])
frame = comp(groups["yellow_frame"])
center = comp(groups["center"])
S = rim.width
c = S / 2
font = ImageFont.truetype(FONT, 46)
small = ImageFont.truetype(FONT, 38)

# Icons and labels go on the disc, so they turn with it.
for i, (label, icon) in enumerate(POCKETS):
    ang = math.radians(i * 45)
    tile = Image.new("RGBA", (260, 300), (0, 0, 0, 0))
    ic = Image.open(f"{R}{icon}.png").convert("RGBA")
    ic.thumbnail((150, 150), Image.LANCZOS)
    tile.alpha_composite(ic, ((260 - ic.width) // 2, (150 - ic.height) // 2))
    f = font if len(label) <= 3 else small
    txt = Image.new("RGBA", (260, 70), (0, 0, 0, 0))
    ImageDraw.Draw(txt).text((130, 35), label, font=f, anchor="mm", fill="white", stroke_width=6, stroke_fill="#1b2a6e")
    if 90 < i * 45 < 270:
        txt = txt.rotate(180)  # bottom half: keep the words the right way up
    tile.alpha_composite(txt, (0, 161))
    tile = tile.rotate(-i * 45, resample=Image.BICUBIC, expand=True)
    r = 262  # from the centre to the middle of the tile
    x = c + r * math.sin(ang) - tile.width / 2
    y = c - r * math.cos(ang) - tile.height / 2
    disc.alpha_composite(tile, (int(round(x)), int(round(y))))

# The centre button gets SPIN.
d = ImageDraw.Draw(center)
d.text((c, c - 2), "SPIN", font=ImageFont.truetype(FONT, 50), anchor="mm", fill="white", stroke_width=5, stroke_fill="#8a0d1d")


def wheel(angle, size):
    im = rim.copy()
    im.alpha_composite(disc.rotate(-angle, resample=Image.BICUBIC, center=(c, c)))
    im.alpha_composite(frame)
    im.alpha_composite(center)
    return im.resize((size, size), Image.LANCZOS)


SCREEN = np.array([30, 22, 88], dtype=np.float32)  # spin screen purple, under the GIF's soft rim pixels


def gif_frame(im):
    a = np.asarray(im).astype(np.float32)
    al = a[..., 3:] / 255
    rgb = a[..., :3] * al + SCREEN * (1 - al)
    pal = Image.fromarray(rgb.astype(np.uint8), "RGB").quantize(255, dither=Image.Dither.NONE)
    idx = np.asarray(pal).copy()
    idx[al[..., 0] < 0.4] = 255
    f = Image.fromarray(idx.astype(np.uint8), "P")
    f.putpalette(pal.getpalette()[: 255 * 3] + [0, 0, 0])
    return f


os.makedirs(OUT, exist_ok=True)
FRAMES, MS = 30, 60  # 1.8 s; the app waits WHEEL_GIF_MS (1740) before the prize pop-up
for k in range(len(POCKETS)):
    end = -k * 45 - 360 * 4  # lands pocket k at the top after four turns
    wheel(-k * 45, 720).save(f"{OUT}/spin-{k}.png", optimize=True)
    frames = []
    for t in range(FRAMES):
        p = t / (FRAMES - 1)
        e = 1 - (1 - p) ** 3  # ease out: fast, then slows onto the pocket
        frames.append(gif_frame(wheel(end * e, 360)))
    frames[0].save(f"{OUT}/spin-{k}.gif", save_all=True, append_images=frames[1:], duration=MS, disposal=2, transparency=255)
    print("wheel", k)
