import type {Reward} from "../event-rewards";
import {localePack,type Locale} from "./index";
import {gameCatalogText} from "./game-catalog-text";

export function gameRewardName(reward:Pick<Reward,"name"|"itemId"|"decorationId">,locale:Locale):string{
 if(locale==="en")return reward.name;
 // Preserve original source wording when the selected pack has no reviewed match.
 return localePack(locale)?.rewardName?.(reward)??gameCatalogText(reward.name,locale);
}
