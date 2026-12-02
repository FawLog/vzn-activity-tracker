import type {Locale} from "./index";
// Official Russian Help Center terms; other catalog names need client verification.
// https://centurygames.helpshift.com/hc/ru/64-whiteout-survival/
const ru:Readonly<Record<string,string>>={"foundry-battle":"Битва за литейную","canyon-clash":"Битва в каньоне","bear-hunt":"Охота на зверя","alliance-championship":"Чемпионат альянса","alliance-mobilization":"Мобилизация альянса","mercenary-prestige":"Престиж наемника","fishing-tournament":"Рыболовный турнир","tundra-adventure":"Приключения в тундре","frostfire-mine":"Рудник ледяного огня"};
const terms:Partial<Record<Locale,Readonly<Record<string,string>>>>={ru};
export function gameTitle(id:string,original:string,locale:Locale):string{return terms[locale]?.[id]??original}
