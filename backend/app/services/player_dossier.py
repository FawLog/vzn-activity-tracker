"""Allowlisted v1 profile fields; selectors are independent of game activity."""
from __future__ import annotations

import math
import re


def obj(value: object) -> dict:
    return value if isinstance(value, dict) else {}


def array(value: object, limit: int) -> list:
    return value[:limit] if isinstance(value, list) else []


def short(value: object) -> str | None:
    if isinstance(value, str):
        return value.strip()[:96] or None
    return None


def identifier(value: object) -> str | None:
    if isinstance(value, bool) or not isinstance(value, (str, int)):
        return None
    s = str(value).strip()
    return s if re.fullmatch(r"[a-zA-Z0-9_-]{1,48}", s) else None


def fid(value: object) -> str | None:
    s = identifier(value)
    return s if s and re.fullmatch(r"[0-9]{1,20}", s) else None


def scalar(value: object) -> int | float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, str):
        if not re.fullmatch(r"-?[0-9]{1,16}(?:\.[0-9]{1,6})?", value.strip()):
            return None
        value = float(value) if "." in value else int(value)
    if isinstance(value, (int, float)) and abs(value) <= 10**15 and math.isfinite(value):
        return value
    return None


def whole(value: object) -> int | None:
    n = scalar(value)
    return int(n) if n is not None and n >= 0 and n == int(n) else None


# Public /v1 board slugs and the identifiers used on Whiteout Stats' own pages.
_BOARD_TYPES = {
    "3": "personal_power", "4": "kills", "5": "furnace", "6": "rebel_conquest",
    "7": "single_hero", "8": "hero_total", "9": "troop_power", "10": "building_power",
    "11": "research_power", "12": "hero_no_equip", "13": "hero_equip",
    "14": "chief_gear", "15": "chief_charm", "16": "pet_power",
    "18": "island_prosperity", "19": "migrant_score", "20": "labyrinth",
    "21": "land_of_heroes", "22": "cave_of_monsters", "23": "charm_mine",
    "24": "research_center", "25": "gear_forge", "26": "gaia_heart",
    "27": "hero_no_equip", "28": "hero_equip", "29": "master_power",
}
_ALIASES = {
    "power": "personal_power", "chief_power": "personal_power", "gov_power": "personal_power",
    "kill_count": "kills", "furnace_level": "furnace", "town_center_level": "furnace",
    "exploration_stage": "rebel_conquest",
    "heroes_total_power": "hero_total", "hero_s_total_power": "hero_total",
    "hero_total_power": "hero_total", "hero_gear_power": "hero_equip",
    "tech_power": "research_power", "science_power": "research_power",
    "chief_gear_power": "chief_gear", "governor_gear_power": "chief_gear", "lord_equip": "chief_gear",
    "chief_charm_power": "chief_charm", "governor_charm": "chief_charm", "lord_gem": "chief_charm",
    "expert_power": "master_power", "the_labyrinth": "labyrinth", "mystic_trial": "labyrinth",
    "coliseum": "land_of_heroes", "forest": "cave_of_monsters", "crystal_cave": "charm_mine",
    "knowledge_nexus": "research_center", "molten_fort": "gear_forge", "radiant_spire": "gaia_heart",
}
KNOWN_BOARDS = frozenset(_BOARD_TYPES.values())
STAGE_BOARDS = frozenset(("land_of_heroes", "cave_of_monsters", "charm_mine", "research_center", "gear_forge", "gaia_heart"))


def board_key(*values: object) -> str | None:
    for value in values:
        if isinstance(value, (str, int)):
            key = re.sub(r"[^a-z0-9]+", "_", str(value).lower()).strip("_")
            canonical = _BOARD_TYPES.get(key, _ALIASES.get(key, key))
            if canonical in KNOWN_BOARDS:
                return canonical
    return None


def board_value(entry: dict, key: str | None = None) -> int | float | str | None:
    raw = entry.get("value", entry.get("score"))
    display = entry.get("value_label")
    for value in (display, raw):
        if isinstance(value, str) and re.fullmatch(r"[0-9]{1,5}-[0-9]{1,3}", value.strip()):
            return value.strip()
    number = scalar(raw)
    if key in STAGE_BOARDS and isinstance(number, int) and number > 0:
        # The provider encodes its tower stages as a tower prefix and a
        # 1-based level. Use the same chapter/step convention as its site.
        level = number % 10000
        if level:
            return f"{(level - 1) // 10 + 1}-{(level - 1) % 10 + 1}"
    return number if number is not None and number >= 0 else None


def board_standing(entry: dict) -> int | None:
    return next((value for key in ("state_rank", "kingdom_rank", "rank", "standing")
                 if (value := whole(entry.get(key)))), None)


def normalize_player_boards(ranks: dict) -> list[dict]:
    found = {}
    for entry in map(obj, array(ranks.get("leaderboards"), 50)):
        key = board_key(entry.get("key"), entry.get("rank_type"), entry.get("type"), entry.get("board"), entry.get("name"))
        name = short(entry.get("name"))
        value, standing = board_value(entry, key), board_standing(entry)
        if (key or name) and (value is not None or standing):
            # Preserve documented additional ranked categories even before a
            # local translation is available; labels are rendered as text.
            code = key or "other:" + name.casefold()
            found.setdefault(code, {"key": code, "label": None if key else name, "value": value, "rank": standing})
    for key in ("migrant_score", "labyrinth"):
        value, standing = scalar(ranks.get(key)), whole(ranks.get("migrant_rank" if key == "migrant_score" else "labyrinth_rank"))
        if value is not None or standing:
            previous = found.get(key, {})
            found[key] = {"key": key, "label": None,
                          "value": value if value is not None else previous.get("value"),
                          "rank": standing or previous.get("rank")}
    return list(found.values())


def _metrics(entry: dict, *keys: str) -> dict:
    return {key: value for key in keys if (value := scalar(entry.get(key))) is not None and value >= 0}


def normalize_arena_heroes(value: object) -> list[dict]:
    result = []
    for hero in map(obj, array(value, 12)):
        name = short(hero.get("name"))
        if not name:
            continue
        gear = []
        for item in map(obj, array(hero.get("gear"), 4)):
            if not (label := short(item.get("name")) or short(item.get("slot"))):
                continue
            gear.append({
                "name": label, "slot": short(item.get("slot")), "troop": short(item.get("troop_label")) or identifier(item.get("troop")),
                "eid": identifier(item.get("eid")),
                "sid": whole(item.get("sid")),
                "quality_key": short(item.get("quality_key")),
                "quality": short(item.get("quality_label")) or short(item.get("quality_key")) or whole(item.get("quality")),
                "red": item.get("red") is True,
                **_metrics(item, "enhancement_level", "refine_level", "gear_level"),
            })
        skills = []
        for skill in map(obj, array(hero.get("skill_levels"), 16)):
            key, level = identifier(skill.get("id")), whole(skill.get("level"))
            if key and level is not None:
                skills.append({"id": key, "level": level, "name": short(skill.get("name"))})
        widget = None
        weapon = obj(hero.get("exclusive_gear"))
        if weapon:
            widget = {
                "name": short(weapon.get("name")), "slot": short(weapon.get("slot")),
                **_metrics(weapon, "level", "atk_ratio", "hp_ratio", "def_ratio", "power_ratio"),
                "attributes": [
                    {"label": label, "value": v}
                    for attr in map(obj, array(weapon.get("slg_attr"), 16))
                    if (label := short(attr.get("label")) or identifier(attr.get("id"))) and (v := scalar(attr.get("value"))) is not None
                ],
            }
        result.append({
            "id": identifier(hero.get("id")), "name": name, "star_label": short(hero.get("star_label")),
            "quality": short(hero.get("quality")) or whole(hero.get("quality")),
            **_metrics(hero, "level", "star", "stars", "position", "power", "exclusive_gear_level"),
            "skills": skills, "gear": gear, "exclusive_gear": widget,
        })
    return sorted(result, key=lambda x: x.get("position", 999))
