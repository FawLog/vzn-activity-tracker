import type {ArenaHeroGear} from "./types";

const slots = ["goggles", "gloves", "belt", "boots"] as const;
const troops = ["infantry", "lancer", "marksman"] as const;
const qualities = ["common", "uncommon", "rare", "epic", "mythic", "legendary"] as const;

const slotCodes = new Map([
  ["helmet", 1], ["head", 1], ["goggles", 1], ["gloves", 2], ["gauntlets", 2],
  ["armor", 3], ["chest", 3], ["belt", 3], ["boots", 4], ["shoes", 4],
]);
const troopCodes = new Map([
  ["infantry", 1], ["lancer", 2], ["cavalry", 2], ["marksman", 3], ["archer", 3],
  ["1", 1], ["2", 2], ["3", 3],
]);
const qualityCodes = new Map<string, number>([
  ["common", 1], ["grey", 1], ["gray", 1], ["uncommon", 2], ["green", 2],
  ["rare", 3], ["blue", 3], ["epic", 4], ["purple", 4],
  ["mythic", 5], ["mythical", 5], ["gold", 5], ["orange", 5],
  ["legendary", 6], ["red", 6],
]);
function code(value: number | string | null | undefined, names: ReadonlyMap<string, number>, max: number) {
  const key = String(value ?? "").trim().toLowerCase().replace(/\s+gear$/, "");
  return names.get(key) ?? (/^[1-9]$/.test(key) && Number(key) <= max ? Number(key) : undefined);
}

export function heroEquipmentArt(item: ArenaHeroGear) {
  // The documented EID is a game catalog identifier, not a URL. Its middle
  // digits identify slot, troop and base rarity (also used by Whiteout Stats).
  const eid = /^10([1-4])([1-3])([1-5])\d{2}$/.exec(item.eid ?? "");
  const slot = code(item.slot, slotCodes, 4) ?? code(item.sid, slotCodes, 4) ?? (eid ? +eid[1] : undefined);
  const troop = code(item.troop, troopCodes, 3) ?? (eid ? +eid[2] : undefined);
  const explicit = code(item.quality_key, qualityCodes, 6) ?? code(item.quality, qualityCodes, 6);
  const quality = item.red || (item.enhancement_level ?? item.gear_level ?? 0) >= 101 ? 6 : explicit ?? (eid ? +eid[3] : undefined);
  const baseQuality = quality === 6 ? (eid ? +eid[3] : 5) : quality;
  const sprite = slot && troop && baseQuality
    ? ((slot - 1) * 3 + troop - 1) * 5 + baseQuality - 1 : undefined;
  return {slot: slot ? slots[slot - 1] : undefined, troop: troop ? troops[troop - 1] : undefined,
    quality: quality ? qualities[quality - 1] : undefined, sprite};
}
