import type {Locale} from "./index";
// Official Russian Help Center terms, checked 2026-12-02:
// https://centurygames.helpshift.com/hc/ru/64-whiteout-survival/
// Reference and community wording below; provisional names are owner-approved, not client-verified.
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
  "brothers-in-arms": "Братья по оружию",
  // Community guides, matched by event mechanics against whiteout-survival-data 0.11.0.
  // These are reference translations, not verified in the Russian game client.
  // https://belayamgla.ru/sobytie-usmirenie-zverej/
  "defeat-nearby-beasts": "Усмирение зверей",
  // https://belayamgla.ru/sobytie-zvezda-tundry/
  "tundra-star": "Звезда тундры",
  // https://belayamgla.ru/sobytie-hranilishhe-enigmy/
  "vault-of-enigma": "Хранилище энигмы",
  // https://belayamgla.ru/sobytie-sverhurochnaya-rabota/
  "working-overtime-2": "Сверхурочная работа",
  // https://belayamgla.ru/sobytie-podgotovka-k-vojne/
  "war-preparation": "Подготовка к войне",
  // https://belayamgla.ru/sobytie-polnaya-ekipirovka/
  "stand-of-arms": "Полная экипировка",
  // https://belayamgla.ru/sobytie-vzrashhivanie-geroev/
  "grow-your-heroes": "Взращивание героев",
  // https://belayamgla.ru/
  "power-up": "Усиление",
  // https://belayamgla.ru/sobytie-put-sveta/
  "journey-of-light": "Путь света",
  // https://belayamgla.ru/sobytie-razvitie-tehnologij/
  "develop-new-tech": "Развитие технологий",
  // https://belayamgla.ru/sobytie-razvitie-tehnologij/
  "develop-new-tech-2": "Развитие технологий (2)",
  // https://theriagames.com/ru/guide/whiteout-survival-crystal-reactivation-guide/
  "crystal-reactivation-2": "Реактивация кристаллов",
  // https://theriagames.com/ru/guide/whiteout-survival-heros-mission-guide/
  "heros-mission": "Миссия героя",
  // Community wording only, not client-verified. Beast Whisperer timing differs in the guide;
  // do not infer schedule rules from terminology sources. Tundra Games wording is normalized Russian.
  // https://theriagames.com/ru/guide/whiteout-survival-snow-leopard-guide/
  "beast-whisperer": "Заклинатель зверей",
  // https://theriagames.com/ru/guide/whiteout-survival-home-and-beyond-guide/
  "home-beyond": "Дом и за его пределами",
  // https://theriagames.com/ru/guide/whiteout-survival-symphony-of-change-guide/
  "symphony-of-change": "Симфония перемен",
  // https://theriagames.com/ru/guide/whiteout-survival-tundra-games-guide/
  "tundra-games": "Игры тундры",
  // Hero Rally confirmed in the Russian client by the portal owner, 2026-12-03.
  "hero-rally": "Героический рейд",
  // Owner-approved provisional translations, 2026-12-03; may be corrected later.
  "city-development": "Развитие города",
  "plan-your-city": "Планирование города",
  "return-to-tundra": "Возвращение в тундру",
  "romance-season": "Сезон романтики",
  "shining-city-pack": "Набор «Сияющий город»",
  "silver-shell-events": "События серебряных ракушек",
  "trial-event": "Испытание",
  "trusted-chief": "Надёжный вождь"
};
const terms:Partial<Record<Locale,Readonly<Record<string,string>>>>={ru};
// Keep confidence separate from localized wording. Community names must not be presented as client-verified.
const communityRu=new Set<string>(["ginas-revenge","king-of-icefield","hall-of-heroes","mia-fortune","armament-competition","officer-project","flame-and-fang","lucky-wheel","hall-of-chief","brothers-in-arms","defeat-nearby-beasts","tundra-star","vault-of-enigma","working-overtime-2","war-preparation","stand-of-arms","grow-your-heroes","power-up","journey-of-light","develop-new-tech","develop-new-tech-2","crystal-reactivation-2","heros-mission","beast-whisperer","home-beyond","symphony-of-change","tundra-games"]);
const provisionalRu=new Set<string>(["city-development","plan-your-city","return-to-tundra","romance-season","shining-city-pack","silver-shell-events","trial-event","trusted-chief"]);
function lookup(dictionary:Readonly<Record<string,string>>|undefined,id:string):string|undefined{return dictionary&&Object.hasOwn(dictionary,id)?dictionary[id]:undefined}
export function gameTitle(id:string,original:string,locale:Locale):string{return lookup(terms[locale],id)??original}
export function gameSearchTitles(id:string,original:string):string[]{return [original,...Object.values(terms).map(dictionary=>lookup(dictionary,id)).filter((value):value is string=>!!value)]}
export function hasGameTitle(id:string,locale:Locale):boolean{return locale==="en"||!!lookup(terms[locale],id)}
export function gameTitleStatus(id:string,locale:Locale):"original"|"community"|"reference"|"provisional"{if(locale==="en"||!hasGameTitle(id,locale))return "original";return locale==="ru"&&provisionalRu.has(id)?"provisional":locale==="ru"&&communityRu.has(id)?"community":"reference"}
