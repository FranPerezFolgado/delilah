#!/usr/bin/env python3
"""Draws the menu bar icons (app/src/assets/tray/*.png).

macOS template images: black on transparent, the system tints them for light and
dark menu bars. 36 px, shown at 18 pt (Tauri scales tray icons to 18 pt high).
Idle is a ring, working a ring with a dot, attention a filled disc.

Run: python3 scripts/make-tray-icons.py  (needs Pillow)
"""
from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 36
SCALE = 8  # draw large, then downsample for smooth edges
OUT = Path(__file__).resolve().parent.parent / "app" / "src" / "assets" / "tray"


def draw(kind: str) -> Image.Image:
    big = SIZE * SCALE
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pad = 5 * SCALE
    box = (pad, pad, big - pad, big - pad)
    if kind == "attention":
        d.ellipse(box, fill=(0, 0, 0, 255))
    else:
        d.ellipse(box, outline=(0, 0, 0, 255), width=3 * SCALE)
    if kind == "working":
        r = 6 * SCALE
        c = big // 2
        d.ellipse((c - r, c - r, c + r, c + r), fill=(0, 0, 0, 255))
    return img.resize((SIZE, SIZE), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for kind in ("idle", "working", "attention"):
        draw(kind).save(OUT / f"{kind}.png")
        print(OUT / f"{kind}.png")


if __name__ == "__main__":
    main()
