"""Bundle exact gear sprites from Whiteout Stats' public game art.

Download equipment_icon_<eid>.png to an input folder from
https://whiteoutstats.com/assets/icons/ (also published in GachaData's gear
catalog). Only the local atlas is served at runtime. Requires Pillow.
Usage: python frontend/build/build-hero-gear-atlas.py /path/to/inputs
"""
from pathlib import Path
import sys

from PIL import Image, ImageOps

source = Path(sys.argv[1])
output = Path(__file__).resolve().parents[1] / "src/assets/hero-gear.webp"
cell, columns = 56, 10
atlas = Image.new("RGBA", (cell * columns, 6 * cell))
index = 0
for slot in range(1, 5):
    for troop in range(1, 4):
        for quality in range(1, 6):
            stem = source / f"equipment_icon_10{slot}{troop}{quality}01"
            path = stem.with_suffix(".png")
            with Image.open(path if path.is_file() else stem.with_suffix(".webp")) as art:
                art = art.convert("RGBA")
                if not art.getbbox():
                    raise ValueError(f"Empty sprite: {stem}")
                art = ImageOps.contain(art.crop(art.getbbox()), (48, 48), Image.Resampling.LANCZOS)
                atlas.alpha_composite(art, (index % columns * cell + (cell - art.width) // 2,
                                            index // columns * cell + (cell - art.height) // 2))
            index += 1
atlas.save(output, "WEBP", quality=86, method=6)
