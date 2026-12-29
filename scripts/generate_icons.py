"""Generate the PWA/app icons for 任務清單.

Usage (from the project root):
    python scripts/generate_icons.py

Requires Pillow and numpy. The icons are drawn from scratch so the project has
no third-party visual assets to license.
"""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
OUT.mkdir(exist_ok=True)

S = 2048
C = S / 2

FOREST_LIGHT = np.array([58, 90, 82], dtype=np.float32)
FOREST_DARK = np.array([28, 46, 41], dtype=np.float32)
GOLD = (222, 196, 150, 255)
GOLD_SOFT = (218, 188, 138, 150)
GOLD_DIM = (218, 188, 138, 70)
CREAM = (246, 236, 214, 255)
GOLD_DARK = (192, 150, 96, 255)
SEAL = (176, 71, 47, 255)


def background() -> Image.Image:
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    t = (xx / S * 0.58 + yy / S * 0.42)[..., None]
    rgb = FOREST_LIGHT * (1.0 - t) + FOREST_DARK * t
    glow = np.exp(-(((xx / S - 0.32) ** 2 + (yy / S - 0.24) ** 2) / 0.16))[..., None]
    rgb = np.clip(rgb + glow * np.array([20.0, 32.0, 27.0]), 0, 255).astype(np.uint8)
    alpha = np.full((S, S, 1), 255, dtype=np.uint8)
    return Image.fromarray(np.concatenate([rgb, alpha], axis=2), "RGBA")


def polar(radius: float, angle_deg: float) -> tuple[float, float]:
    angle = math.radians(angle_deg - 90)
    return (C + math.cos(angle) * radius, C + math.sin(angle) * radius)


def draw_icon(path: Path, size: int, border: bool = True) -> None:
    base = background()
    deco = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(deco)

    if border:
        d.rounded_rectangle((132, 132, S - 132, S - 132), radius=380, outline=(226, 200, 158, 135), width=18)
        d.rounded_rectangle((182, 182, S - 182, S - 182), radius=336, outline=(226, 200, 158, 78), width=6)
        for angle in (0, 90, 180, 270):
            x, y = polar(122, angle)
            d.ellipse((x - 12, y - 12, x + 12, y + 12), fill=(226, 200, 158, 200))

    # Subtle compass rings.
    d.ellipse((C - 660, C - 660, C + 660, C + 660), outline=GOLD_DIM, width=7)
    d.ellipse((C - 625, C - 625, C + 625, C + 625), outline=GOLD_SOFT, width=20)
    d.ellipse((C - 570, C - 570, C + 570, C + 570), outline=GOLD_DIM, width=5)

    # Eight-point compass star with faceted shading.
    tips = []
    valleys = []
    for index in range(8):
        radius = 545 if index % 2 == 0 else 382
        tips.append(polar(radius, index * 45))
        valleys.append(polar(142, index * 45 + 22.5))

    star_points = []
    for index in range(8):
        star_points.append(tips[index])
        star_points.append(valleys[index])
    d.polygon(star_points, fill=CREAM)

    for index in range(8):
        tip = tips[index]
        valley = valleys[index]
        d.polygon([(C, C), tip, valley], fill=GOLD_DARK)

    # Central wax-seal medallion.
    d.ellipse((C - 156, C - 156, C + 156, C + 156), fill=(30, 50, 45, 255), outline=GOLD, width=14)
    d.ellipse((C - 120, C - 120, C + 120, C + 120), fill=SEAL, outline=(236, 201, 143, 255), width=7)
    d.polygon([polar(64, 0), polar(26, 90), polar(64, 180), polar(26, 270)], fill=CREAM)
    d.polygon([polar(64, 0), polar(26, 270), polar(64, 180), polar(26, 90)], fill=(221, 178, 109, 255))

    # Cardinal ornaments between the star and the outer boundary.
    for angle in (0, 90, 180, 270):
        x, y = polar(744, angle)
        d.polygon(
            [(x, y - 30), (x + 18, y), (x, y + 30), (x - 18, y)],
            fill=(216, 183, 125, 195),
        )
        for side in (-1, 1):
            sx, sy = polar(744, angle)
            d.ellipse((sx + side * 48 - 6, sy - 6, sx + side * 48 + 6, sy + 6), fill=(216, 183, 125, 150))

    base.alpha_composite(deco)

    # Soft inner glow behind the compass for depth.
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((C - 440, C - 440, C + 440, C + 440), fill=(245, 226, 185, 34))
    glow = glow.filter(ImageFilter.GaussianBlur(150))
    base.alpha_composite(glow)

    final = base.resize((size, size), Image.Resampling.LANCZOS)
    final.save(path, "PNG", optimize=True)


def main() -> None:
    draw_icon(OUT / "icon-512.png", 512, border=True)
    draw_icon(OUT / "icon-192.png", 192, border=True)
    draw_icon(OUT / "apple-touch-icon.png", 180, border=True)
    draw_icon(OUT / "icon-maskable-512.png", 512, border=False)
    draw_icon(OUT / "favicon-32.png", 32, border=False)
    ico_source = Image.open(OUT / "icon-192.png")
    ico_source.save(OUT / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])
    print("Icons written to", OUT)


if __name__ == "__main__":
    main()
