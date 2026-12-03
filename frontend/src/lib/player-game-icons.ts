import type {ChiefGearRarity, ChiefGearSlot} from "./types";
import capCommon from "whiteout-survival-data/images/chief-gear/Cap-Common.png";
import capRare from "whiteout-survival-data/images/chief-gear/Cap-Rare.png";
import capEpic from "whiteout-survival-data/images/chief-gear/Cap-Epic.png";
import capMythic from "whiteout-survival-data/images/chief-gear/Cap-Mythic.png";
import capLegendary from "whiteout-survival-data/images/chief-gear/Cap-Legendary.png";
import coatCommon from "whiteout-survival-data/images/chief-gear/Coat-Common.png";
import coatRare from "whiteout-survival-data/images/chief-gear/Coat-Rare.png";
import coatEpic from "whiteout-survival-data/images/chief-gear/Coat-Epic.png";
import coatMythic from "whiteout-survival-data/images/chief-gear/Coat-Mythic.png";
import coatLegendary from "whiteout-survival-data/images/chief-gear/Coat-Legendary.png";
import ringCommon from "whiteout-survival-data/images/chief-gear/Ring-Common.png";
import ringRare from "whiteout-survival-data/images/chief-gear/Ring-Rare.png";
import ringEpic from "whiteout-survival-data/images/chief-gear/Ring-Epic.png";
import ringMythic from "whiteout-survival-data/images/chief-gear/Ring-Mythic.png";
import ringLegendary from "whiteout-survival-data/images/chief-gear/Ring-Legendary.png";
import watchCommon from "whiteout-survival-data/images/chief-gear/Watch-Common.png";
import watchRare from "whiteout-survival-data/images/chief-gear/Watch-Rare.png";
import watchEpic from "whiteout-survival-data/images/chief-gear/Watch-Epic.png";
import watchMythic from "whiteout-survival-data/images/chief-gear/Watch-Mythic.png";
import watchLegendary from "whiteout-survival-data/images/chief-gear/Watch-Legendary.png";
import pantsCommon from "whiteout-survival-data/images/chief-gear/Pants-Common.png";
import pantsRare from "whiteout-survival-data/images/chief-gear/Pants-Rare.png";
import pantsEpic from "whiteout-survival-data/images/chief-gear/Pants-Epic.png";
import pantsMythic from "whiteout-survival-data/images/chief-gear/Pants-Mythic.png";
import pantsLegendary from "whiteout-survival-data/images/chief-gear/Pants-Legendary.png";
import weaponCommon from "whiteout-survival-data/images/chief-gear/Weapon-Common.png";
import weaponRare from "whiteout-survival-data/images/chief-gear/Weapon-Rare.png";
import weaponEpic from "whiteout-survival-data/images/chief-gear/Weapon-Epic.png";
import weaponMythic from "whiteout-survival-data/images/chief-gear/Weapon-Mythic.png";
import weaponLegendary from "whiteout-survival-data/images/chief-gear/Weapon-Legendary.png";
// These are local, bundled assets. A record never supplies a remote URL.
const gearIcons: Record<ChiefGearSlot, Record<ChiefGearRarity, string>> = {
  cap: {common: capCommon, rare: capRare, epic: capEpic, mythic: capMythic, legendary: capLegendary},
  coat: {common: coatCommon, rare: coatRare, epic: coatEpic, mythic: coatMythic, legendary: coatLegendary},
  ring: {common: ringCommon, rare: ringRare, epic: ringEpic, mythic: ringMythic, legendary: ringLegendary},
  watch: {common: watchCommon, rare: watchRare, epic: watchEpic, mythic: watchMythic, legendary: watchLegendary},
  pants: {common: pantsCommon, rare: pantsRare, epic: pantsEpic, mythic: pantsMythic, legendary: pantsLegendary},
  weapon: {common: weaponCommon, rare: weaponRare, epic: weaponEpic, mythic: weaponMythic, legendary: weaponLegendary},
};

const troopRows = {infantry:0, lancer:1, marksman:2} as const;
export type TroopClass = keyof typeof troopRows;

export function troopPortraitViewBox(troop: TroopClass, tier?: number) {
  if (tier === undefined || !Number.isInteger(tier) || tier < 1 || tier > 12) return undefined;
  return `${(tier - 1) * 64} ${troopRows[troop] * 79} 64 79`;
}
export const gearSlotOrder = ["cap", "coat", "ring", "watch", "pants", "weapon"] as const;

export function chiefGearIcon(slot?: ChiefGearSlot | null, rarity?: ChiefGearRarity | null) {
  if (!slot || !rarity || !Object.hasOwn(gearIcons, slot) || !Object.hasOwn(gearIcons[slot], rarity)) return undefined;
  return gearIcons[slot][rarity];
}
