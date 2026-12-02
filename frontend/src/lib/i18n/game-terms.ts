import type {Locale} from "./index";
// Official Russian Help Center terms, checked 2026-12-02:
// https://centurygames.helpshift.com/hc/ru/64-whiteout-survival/
// Remaining names need client verification. Do not claim guessed translations.
const ru:Readonly<Record<string,string>>={
  "foundry-battle": "Битва за литейную",
  "canyon-clash": "Битва в каньоне",
  "bear-hunt": "Охота на зверя",
  "alliance-championship": "Чемпионат альянса",
  "alliance-mobilization": "Мобилизация альянса",
  "alliance-showdown": "Сражение альянсов",
  "mercenary-prestige": "Престиж наемника",
  "fishing-tournament": "Рыболовный турнир",
  "tundra-adventure": "Приключения в тундре",
  "frostfire-mine": "Рудник ледяного огня",
  "crazy-joe": "Безумный Джо",
  "sunfire-castle": "Битва за замок",
  "state-merger": "Объединение государств",
  "snowbusters": "Снегоуборщики",
  "state-transfer-event": "Перенос государства",
  "tundra-arms-league": "Лига бойцов Тундры",
  "frostdragon-tyrant": "Драконий тиран",
  "svs-state-of-power": "Мощь государств",
  "deadshot": "Меткий выстрел",
  "tundra-album-2": "Альбом тундры",
  "wild-brawl": "Схватка",
  "dreamscape-memory": "Воспоминания о грезах",
  "icefire-warhymn-league": "Лига заветов огнельда",
  "the-labyrinth": "Лабиринт",
  "treasure-hunter": "Охота за сокровищами",
  "tundra-trade-route": "Торговый путь в тундре",
  "tundra-trading-station-guide": "Станция обмена «Тундра»",
  // Frosty Fortune and Vault of Enigma are different source events.
  // https://centurygames.helpshift.com/hc/ru/64-whiteout-survival/faq/6613-what-kind-of-an-event-is-frosty-fortune/
  "frosty-fortune-skin-event": "Морозное сокровище",
  "vision-of-dawn": "Блики зари",
  // Secondary references, not verified in the client. https://endlesswinter.online/ru/guides and https://wosguru.com/ru/heroes
  "ginas-revenge": "Месть Джины",
  "king-of-icefield": "Король ледяного поля",
  "hall-of-heroes": "Зал героев",
  "mia-fortune": "Хижина удачи Мии",
  "armament-competition": "Гонка вооружений",
  "officer-project": "Проект офицера",
  "flame-and-fang": "Пламя и клыки",
  // Community terminology, not client-verified (2026-12-02).
  // https://endlesswinter.online/ru/guides/lucky-wheel-guide
  "lucky-wheel": "Колесо удачи",
  // https://theriagames.com/ru/guide/whiteout-survival-hall-of-chiefs-guide/
  "hall-of-chief": "Зал вождей",
  // https://endlesswinter.online/ru/guides (also used in belaya-mgla-sova58.github.io/cheats.html)
  "brothers-in-arms": "Братья по оружию"
};
const terms:Partial<Record<Locale,Readonly<Record<string,string>>>>={ru};
export function gameTitle(id:string,original:string,locale:Locale):string{return terms[locale]?.[id]??original}
export function gameSearchTitles(id:string,original:string):string[]{return [original,...Object.values(terms).map(dictionary=>dictionary[id]).filter((value):value is string=>!!value)]}
export function hasGameTitle(id:string,locale:Locale):boolean{return locale==="en"||!!terms[locale]?.[id]}
