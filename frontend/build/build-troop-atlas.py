"""Build the 3 × 12 troop portrait atlas from verified Whiteout Stats PNGs.

Supply a directory with {id}.png (the suffix of soldier_avatar_{id}.png
at https://whiteoutstats.com/static/troops/). Runtime uses only the local atlas.
"""
from pathlib import Path
import sys

from PIL import Image

WIDTH, HEIGHT = 64, 79
source = Path(sys.argv[1])
output = Path(__file__).resolve().parents[1] / "src/assets/troop-portraits.webp"
atlas = Image.new("RGBA", (12 * WIDTH, 3 * HEIGHT))
for troop in range(1, 4):
    for tier in range(1, 13):
        with Image.open(source / f"{troop * 10_000 + tier * 100}.png") as sprite:
            if sprite.format != "PNG" or sprite.size != (94, 116):
                raise ValueError(f"Unexpected troop portrait: {sprite.filename}")
            portrait = sprite.convert("RGBA").resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
            atlas.paste(portrait, ((tier - 1) * WIDTH, (troop - 1) * HEIGHT))
atlas.save(output, "WEBP", quality=86, method=6)
