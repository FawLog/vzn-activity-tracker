import type {Reward} from "../../event-rewards";

type ItemTerm={name:string;aliases:readonly string[]};
// Reviewed display translations of pinned v0.11.0 labels, not a game client dump.
// Sources: https://whiteoutlab.ru/packs/chain_enigma_storage_2026_08_15?shot=3
// https://wosguru.com/ru/shop/shops/kasias-shop
// https://wostools.net/ru/alliance-mobilization-calculator
// Secondary references plus descriptive translation; exact client terminology still requires review.
const ru:Readonly<Record<string,ItemTerm>>={
  "essence-stones": {
    "name": "Камни эссенции",
    "aliases": [
      "Essence Stones",
      "Essence Stone"
    ]
  },
  "alliance-token": {
    "name": "Жетон альянса",
    "aliases": [
      "Alliance Token",
      "Alliance Tokens"
    ]
  },
  "fire-crystal": {
    "name": "Кристалл огня",
    "aliases": [
      "Fire Crystal"
    ]
  },
  "refined-fire-crystal": {
    "name": "Очищенный кристалл огня",
    "aliases": [
      "Refined Fire Crystal"
    ]
  },
  "fire-crystal-shard": {
    "name": "Фрагмент кристалла огня",
    "aliases": [
      "Fire Crystal Shard"
    ]
  },
  "enhancement-xp-component-10": {
    "name": "Компонент усиления опыта (10 очков)",
    "aliases": [
      "10 Enhancement XP Component",
      "Enhancement XP Component (10)"
    ]
  },
  "enhancement-xp-component-100": {
    "name": "Компонент усиления опыта (100 очков)",
    "aliases": [
      "100 Enhancement XP Component",
      "Enhancement XP Component (100)"
    ]
  },
  "lucky-hero-gear-chest": {
    "name": "Ящик удачи со снаряжением героя",
    "aliases": [
      "Lucky Hero Gear Chest"
    ]
  },
  "mythic-general-hero-shard": {
    "name": "Мифический общий фрагмент героя",
    "aliases": [
      "Mythic General Hero Shard"
    ]
  },
  "epic-general-hero-shard": {
    "name": "Эпический общий фрагмент героя",
    "aliases": [
      "Epic General Hero Shard"
    ]
  },
  "charm-guide": {
    "name": "Руководство талисмана",
    "aliases": [
      "Charm Guide"
    ]
  },
  "charm-design": {
    "name": "Чертеж талисмана",
    "aliases": [
      "Charm Design"
    ]
  },
  "charm-secrets": {
    "name": "Секреты талисмана",
    "aliases": [
      "Charm Secrets"
    ]
  },
  "design-plans": {
    "name": "Проектные планы",
    "aliases": [
      "Design Plans"
    ]
  },
  "book-of-knowledge": {
    "name": "Книга знаний",
    "aliases": [
      "Book of Knowledge"
    ]
  },
  "common-expert-sigil": {
    "name": "Обычная печать эксперта",
    "aliases": [
      "Common Expert Sigil"
    ]
  },
  "gold-key": {
    "name": "Золотой ключ",
    "aliases": [
      "Gold Key"
    ]
  },
  "platinum-key": {
    "name": "Платиновый ключ",
    "aliases": [
      "Platinum Key"
    ]
  },
  "advanced-teleporter": {
    "name": "Продвинутый телепорт",
    "aliases": [
      "Advanced Teleporter"
    ]
  },
  "championship-badge": {
    "name": "Значок чемпионата",
    "aliases": [
      "Championship Badge"
    ]
  },
  "arsenal-tokens": {
    "name": "Жетоны арсенала",
    "aliases": [
      "Arsenal Tokens"
    ]
  },
  "sunfire-token": {
    "name": "Жетон замка",
    "aliases": [
      "Sunfire Token"
    ]
  },
  "shot-token": {
    "name": "Жетон выстрела",
    "aliases": [
      "Shot Token"
    ]
  },
  "lost-coin": {
    "name": "Потерянная монета",
    "aliases": [
      "Lost Coin"
    ]
  },
  "mythic-expedition-skill-manual": {
    "name": "Мифическое руководство по навыкам экспедиции",
    "aliases": [
      "Mythic Expedition Skill Manual",
      "Mythic Expedition Manual"
    ]
  },
  "mythic-exploration-skill-manual": {
    "name": "Мифическое руководство по навыкам исследования",
    "aliases": [
      "Mythic Exploration Skill Manual",
      "Mythic Exploration Manual"
    ]
  },
  "life-essence": {
    "name": "Эссенция жизни",
    "aliases": [
      "Life Essence"
    ]
  },
  "custom-mission-voucher": {
    "name": "Купон персонального задания",
    "aliases": [
      "Custom Mission Voucher"
    ]
  },
  "truck-voucher": {
    "name": "Ваучер грузовика",
    "aliases": [
      "Truck Voucher"
    ]
  },
  "lucky-chip": {
    "name": "Фишка удачи",
    "aliases": [
      "Lucky Chip"
    ]
  },
  "fiery-heart": {
    "name": "Огненное сердце",
    "aliases": [
      "Fiery Heart"
    ]
  },
  "sail-of-conquest": {
    "name": "Парус завоевания",
    "aliases": [
      "Sail of Conquest"
    ]
  },
  "march-accelerator-i": {
    "name": "Ускоритель марша I",
    "aliases": [
      "March Accelerator I"
    ]
  },
  "march-accelerator-ii": {
    "name": "Ускоритель марша II",
    "aliases": [
      "March Accelerator II"
    ]
  },
  "lv-2-custom-resource-chest": {
    "name": "Персональный ящик с ресурсами ур. 2",
    "aliases": [
      "Lv.2 Custom Resource Chest",
      "Lv. 2 Custom Resource Chest"
    ]
  },
  "lv-3-custom-resource-chest": {
    "name": "Персональный ящик с ресурсами ур. 3",
    "aliases": [
      "Lv.3 Custom Resource Chest",
      "Lv. 3 Custom Resource Chest"
    ]
  },
  "match-stake": {
    "name": "Ставка на матч",
    "aliases": [
      "Match Stake"
    ]
  },
  "champion-stake": {
    "name": "Ставка на чемпиона",
    "aliases": [
      "Champion Stake"
    ]
  },
  "lv-1-custom-resource-chest": {
    "name": "Персональный ящик с ресурсами ур. 1",
    "aliases": [
      "Lv.1 Custom Resource Chest",
      "Lv. 1 Custom Resource Chest"
    ]
  },
  "adventure-coin": {
    "name": "Монета приключений",
    "aliases": [
      "Adventure Coin",
      "Adventure Coins"
    ]
  },
  "chief-gear-materials-chest": {
    "name": "Сундук материалов снаряжения губернатора",
    "aliases": [
      "Chief Gear Materials Chest"
    ]
  },
  "chief-gear-variety-chest": {
    "name": "Сундук с разными материалами снаряжения губернатора",
    "aliases": [
      "Chief Gear Variety Chest"
    ]
  },
  "pickaxe": {
    "name": "Кирка",
    "aliases": [
      "Pickaxe",
      "Pickaxes"
    ]
  },
  "mithril": {
    "name": "Мифрил",
    "aliases": [
      "Mithril"
    ]
  },
  "gina-shard": {
    "name": "Фрагмент Джины",
    "aliases": [
      "Gina Shard"
    ]
  },
  "horn-of-the-cryptid": {
    "name": "Рог криптида",
    "aliases": [
      "Horn of the Cryptid"
    ]
  },
  "splendid-labyrinth-treasure": {
    "name": "Великолепное сокровище лабиринта",
    "aliases": [
      "Splendid Labyrinth Treasure"
    ]
  },
  "labyrinth-treasure": {
    "name": "Сокровище лабиринта",
    "aliases": [
      "Labyrinth Treasure"
    ]
  },
  "glowstone": {
    "name": "Светящийся камень",
    "aliases": [
      "Glowstone"
    ]
  },
  "labyrinth-core": {
    "name": "Ядро лабиринта",
    "aliases": [
      "Labyrinth Core"
    ]
  },
  "custom-mythic-hero-gear-chest": {
    "name": "Сундук мифического снаряжения героя на выбор",
    "aliases": [
      "Custom Mythic Hero Gear Chest"
    ]
  },
  "mythic-general-decoration-component": {
    "name": "Мифический универсальный компонент украшения",
    "aliases": [
      "Mythic General Decoration Component"
    ]
  },
  "steel": {
    "name": "Сталь",
    "aliases": [
      "Steel"
    ]
  },
  // Exact source IDs and aliases; display wording is descriptive unless client verified.
  "gem-of-enigma": {"name":"Алмаз энигмы","aliases":["Gem of Enigma"]},
  "thorn-of-enigma": {"name":"Шип энигмы","aliases":["Thorn of Enigma"]},
  "fortune-token": {"name":"Жетон удачи","aliases":["Fortune Token"]},
  "trade-voucher": {"name":"Купон обмена","aliases":["Trade Voucher"]},
  "strengthening-serum": {"name":"Укрепляющая сыворотка","aliases":["Strengthening Serum"]},
  "war-chant-custom-chest": {"name":"Сундук боевого завета на выбор","aliases":["War Chant Custom Chest"]},
  "luminari-citadel": {"name":"Цитадель Люминари","aliases":["Luminari Citadel"]},
  "hero-s-sanctun": {"name":"Святилище героя","aliases":["Hero's Sanctum"]},
  "serpent-sanctuary": {"name":"Святилище змея ур. 1","aliases":["Lv.1 Serpent Sanctuary"]},
  "dragon-pagoda": {"name":"Пагода дракона ур. 1","aliases":["Lv.1 Dragon Pagoda"]},
  "triumph-of-tyrant": {"name":"Триумф тирана","aliases":["Triumph of Tyrant"]},
  "glory-of-kings": {"name":"Слава королей","aliases":["Glory of Kings"]},
  "trail-of-heroes": {"name":"Путь героев","aliases":["Trail of Heroes"]},
  // Exact aliases from seasonal event reward rows in v0.11.0.
  "dream-fishbit": {"name":"Рыбка грёз","aliases":["Dream Fishbit"]},
  "dreambell": {"name":"Колокольчик грёз","aliases":["Dreambell"]},
  "dream-nest": {"name":"Гнездо грёз","aliases":["Dream Nest"]},
  "common-radiance-treasure": {"name":"Обычное сокровище сияния","aliases":["Common Radiance Treasure"]},
  "premium-radiance-treasure": {"name":"Премиальное сокровище сияния","aliases":["Premium Radiance Treasure"]},
  "exquisite-radiance-treasure": {"name":"Изысканное сокровище сияния","aliases":["Exquisite Radiance Treasure"]},
  "dazzling-radiance-treasure": {"name":"Ослепительное сокровище сияния","aliases":["Dazzling Radiance Treasure"]},
  "pocket-watch": {"name":"Карманные часы","aliases":["Pocket Watch"]},
  "gear-boost-custom-chest": {"name":"Сундук усиления снаряжения на выбор","aliases":["Gear Boost Custom Chest"]},
  "random-chief-charm-material-chest": {"name":"Сундук случайных материалов талисманов губернатора","aliases":["Random Chief Charm Material Chest"]},
  "silver-shell": {"name":"Серебряная ракушка","aliases":["Silver Shell"]},
  "harbor-of-hope": {"name":"Гавань надежды","aliases":["Harbor of Hope"]},
  "skating-rink": {"name":"Каток","aliases":["Skating Rink"]},
  "ski-resort": {"name":"Горнолыжный курорт","aliases":["Ski Resort"]},
  "snowbuster-arena": {"name":"Арена снегоуборщиков","aliases":["Snowbuster Arena"]},
  "map-fragment": {"name":"Фрагмент карты","aliases":["Map Fragment"]},
  "fuel-supply-chest": {"name":"Сундук запасов топлива","aliases":["Fuel Supply Chest"]},
  // Exact album and league reward IDs/aliases.
  "rare-general-scene-fragment-pack": {"name":"Редкий набор универсальных фрагментов сцен","aliases":["Rare General Scene Fragment Pack"]},
  "epic-general-scene-fragment-pack": {"name":"Эпический набор универсальных фрагментов сцен","aliases":["Epic General Scene Fragment Pack"]},
  "mythic-general-scene-fragment-pack": {"name":"Мифический набор универсальных фрагментов сцен","aliases":["Mythic General Scene Fragment Pack"]},
  "general-master-fragment": {"name":"Универсальный мастер-фрагмент","aliases":["General Master Fragment"]},
  "war-chariot": {"name":"Боевая колесница ур. 1","aliases":["Lv.1 War Chariot"]},
  "cannon": {"name":"Пушка ур. 1","aliases":["Lv.1 Cannon"]},
  "warhymn-testament": {"name":"Боевой завет","aliases":["Warhymn Testament"]},
  "treasure-box": {"name":"Сундук сокровищ","aliases":["Treasure Box"]},
  "icefire-way": {"name":"Путь огнельда","aliases":["Icefire Way"]},
  "pet-advancement-materials-custom-chest": {"name":"Сундук материалов развития питомцев на выбор","aliases":["Pet Advancement Materials Custom Chest"]},
  // Residual item variants from the projected catalog audit.
  "crystallite-core": {"name":"Ядро кристаллита","aliases":["Crystallite Core"]},
  "epic-expedition-skill-manual": {"name":"Эпическое руководство навыков экспедиции","aliases":["Epic Expedition Skill Manual"]},
  "epic-exploration-skill-manual": {"name":"Эпическое руководство навыков исследования","aliases":["Epic Exploration Skill Manual"]},
  "expedition": {"name":"Экспедиция","aliases":["Expedition"]}
};
// Decoration IDs are a separate namespace. Match the exact source level/variant.
const decorationTerms:Readonly<Record<string,Readonly<Record<string,string>>>>={
  "cannon": {
    "Lv.1 Cannon": "Пушка ур. 1"
  },
  "harbor-of-hope": {
    "Harbor of Hope": "Гавань надежды"
  },
  "hero-s-sanctun": {
    "Hero's Sanctum": "Святилище героя",
    "Hero's Sanctum Lv. 1": "Святилище героя ур. 1"
  },
  "icefire-way": {
    "Icefire Way": "Путь огнельда"
  },
  "luminari-citadel": {
    "Luminari Citadel": "Цитадель Люминари"
  },
  "skating-rink": {
    "Skating Rink": "Каток"
  },
  "ski-resort": {
    "Ski Resort": "Горнолыжный курорт"
  },
  "snowbuster-arena": {
    "Snowbuster Arena": "Арена снегоуборщиков"
  },
  "war-chariot": {
    "Lv.1 War Chariot": "Боевая колесница ур. 1"
  }
};
const normalized=(value:string)=>value.trim().toLowerCase();
const resources:Readonly<Record<string,[string,string,string]>>={
 meat:["Meat","Мясо","мяса"],wood:["Wood","Древесина","древесины"],
 coal:["Coal","Уголь","угля"],iron:["Iron","Железо","железа"],
 gems:["Gems","Алмазы","алмазов"],"hero-xp":["Hero XP","Опыт героя","опыта героя"]
};
// Resource IDs in the source are not always pack-specific. Never drop pack size,
// secured status, or unknown suffixes. Only translate fully matched source labels.
function resourceLabel(id:string,source:string):string|undefined{
 const match=/^(meat|wood|coal|iron|gems|hero-xp)(?:-([0-9]+[km]?)(-secured)?)?$/.exec(id);
 if(!match)return;
 const [english,name,genitive]=resources[match[1]];
 const text=source.trim();const secured=/\s*\(Secured\)$/i.test(text);
 const plain=text.replace(/\s*\(Secured\)$/i,"").trim();
 const prefix=/^(\d+[kKmM]?)\s+(.+)$/.exec(plain);
 const suffix=/^(.+?)\s*\((\d+[kKmM]?)\)$/.exec(plain);
 const size=prefix?.[1]??suffix?.[2];
 const label=prefix?.[2]??suffix?.[1]??plain;
 if(normalized(label)!==normalized(english))return;
 if(match[2]&&normalized(match[2])!==normalized(size??""))return;
 if(match[3]&&!secured)return;
 const amount=size?.replace(/k$/i," тыс.").replace(/m$/i," млн");
 return (amount?amount+" "+genitive:name)+(secured?" (защищённые)":"");
}
const speedups:Readonly<Record<string,[string,readonly string[]]>>={
 general:["Общее ускорение",["General Speedup"]],
 construction:["Ускорение строительства",["Construction Speedup"]],
 research:["Ускорение исследований",["Research Speedup"]],
 troop:["Ускорение обучения войск",["Troop Training Speedup","Training Speedup"]],
 healing:["Ускорение лечения войск",["Troop Healing Speedup","Healing Speedup"]],
 learning:["Ускорение изучения навыков",["Learning Speedup"]]
};
function speedupLabel(id:string,source:string):string|undefined{
 const match=/^speedup-(general|construction|research|troop|healing|learning)-(\d+)([mh])$/.exec(id);
 if(!match)return;
 const [name,aliases]=speedups[match[1]],n=match[2],unit=match[3];
 const labels=aliases.flatMap(alias=>[n+unit+" "+alias,n+"-"+(unit==="m"?"minute":"hour")+" "+alias]);
 if(!labels.some(label=>normalized(label)===normalized(source)))return;
 return name+" ("+n+(unit==="m"?" мин.":" ч.")+")";
}
export function rewardName(reward:Pick<Reward,"name"|"itemId"|"decorationId">):string|undefined{
 const decorationId=reward.decorationId;
 if(decorationId&&Object.hasOwn(decorationTerms,decorationId)){
  const labels=decorationTerms[decorationId];
  if(Object.hasOwn(labels,reward.name))return labels[reward.name];
 }
 const id=reward.itemId;
 if(!id)return;
 if(Object.hasOwn(ru,id)){
  const term=ru[id];
  if(term.aliases.some(alias=>normalized(alias)===normalized(reward.name)))return term.name;
 }
 return resourceLabel(id,reward.name)??speedupLabel(id,reward.name);
}
