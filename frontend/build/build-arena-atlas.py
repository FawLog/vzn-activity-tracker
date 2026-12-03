"""Regenerate the small gallery from the locked library using Pillow (offline).

Run from any directory after npm ci in frontend:
    python frontend/build/build-arena-atlas.py
The application only distributes the optimized atlas, not the originals.
"""
from pathlib import Path
import json
import re
import unicodedata

from PIL import Image, ImageOps

frontend = Path(__file__).resolve().parents[1]
package = frontend / "node_modules/whiteout-survival-data"
assets = frontend / "src/assets"
cell, columns = 64, 12
entries = []


def append(key, raw):
    if not raw:
        return
    path = package / raw.lstrip("/")
    if path.is_file():
        entries.append((key, path))


heroes = json.loads((package / "data/chief/heroes.json").read_text())
for hero in sorted(heroes, key=lambda value: value["id"]):
    key = re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", hero["id"]).lower())
    append("hero:" + key, hero.get("img"))
    append("widget:" + key, (hero.get("exclusiveWeapon") or {}).get("img"))
gear = json.loads((package / "data/chief/hero-gear-slots.json").read_text())
for slot in gear:
    for troop, raw in sorted(slot["images"].items()):
        append("gear:" + slot["id"] + ":" + troop, raw)

rows = (len(entries) + columns - 1) // columns
atlas = Image.new("RGBA", (cell * columns, cell * rows))
positions = {}
for i, (key, path) in enumerate(entries):
    with Image.open(path) as source:
        rgba = source.convert("RGBA")
        art = ImageOps.contain(rgba.crop(rgba.getbbox() or (0, 0, *rgba.size)), (60, 60), Image.Resampling.LANCZOS)
    x, y = (i % columns) * cell, (i // columns) * cell
    atlas.alpha_composite(art, (x + (cell - art.width) // 2, y + (cell - art.height) // 2))
    positions[key] = [x, y]

atlas.save(assets / "arena-art.webp", "WEBP", quality=83, method=6)
(assets / "arena-art.json").write_text(json.dumps({
    "cell": cell, "width": atlas.width, "height": atlas.height, "positions": positions,
}, indent=2) + "\n")
