import {beforeAll,expect,it} from "vitest";
import {gameEvents,catalogVersion} from "../game-event-catalog";
import {catalogCoverage} from "./catalog-coverage";
import {gameRewardName} from "./game-items";
import {gameCatalogText} from "./game-catalog-text";
import {gameTitle,gameSearchTitles} from "./game-terms";
import {loadLocale} from "./index";
beforeAll(async()=>{await loadLocale("ru")});

it("translates by ID and accepted wording without losing pack variants or changing source data",()=>{
 const reward={itemId:"essence-stones",name:"Essence Stone",amount:5};
 expect(gameRewardName(reward,"ru")).toBe("Камни эссенции");
 expect(gameRewardName(reward,"en")).toBe(reward.name);
 expect(reward).toEqual({itemId:"essence-stones",name:"Essence Stone",amount:5});
 expect(gameRewardName({itemId:"meat",name:"100K Meat (Secured)"},"ru")).toBe("100 тыс. мяса (защищённые)");
 expect(gameRewardName({itemId:"meat",name:"Meat (10k)"},"ru")).toBe("10 тыс. мяса");
 expect(gameRewardName({itemId:"meat",name:"Unknown special Meat pack"},"ru")).toBe("Unknown special Meat pack");
 expect(gameRewardName({itemId:"mythic-general-hero-shard",name:"Hero of the Season Shard"},"ru")).toBe("Фрагмент героя сезона");
 expect(gameRewardName({itemId:"mythic-general-hero-shard",name:"Unknown season shard variant"},"ru")).toBe("Unknown season shard variant");
 expect(gameRewardName({itemId:"lv-3-custom-resource-chest",name:"Lv. 3 Custom Secured Resource Chest"},"ru")).toBe("Сундук защищённых ресурсов на выбор ур. 3");
 expect(gameRewardName({itemId:"mithril",name:"Mithril"},"ru")).toBe("Мифрил");
 expect(gameRewardName({itemId:"meat",name:"Resource Supply Chest"},"ru")).toBe("Сундук припасов");
 expect(gameRewardName({itemId:"speedup-research-5m",name:"5-minute research speedup"},"ru")).toBe("Ускорение исследований (5 мин.)");
 expect(gameRewardName({itemId:"speedup-research-5m",name:"1h Research Speedup"},"ru")).toBe("1h Research Speedup");
});
it("inventories unique source variants across the pinned catalog without mutation",()=>{
 const original=JSON.stringify(gameEvents);
 const audit=catalogCoverage(gameEvents,"ru");
 console.info("Catalog i18n coverage "+catalogVersion+" "+JSON.stringify(audit.summary));
 // Compact residual inventory is useful in ordinary CI logs, without changing CI configuration.
 for(const term of audit.missing)console.info("Catalog i18n missing "+JSON.stringify({kind:term.kind,id:term.id,source:term.source,events:term.events}));
 if((globalThis as typeof globalThis & {process?:{env?:Record<string,string|undefined>}}).process?.env?.VZN_I18N_AUDIT==="1")console.info(JSON.stringify(audit.missing,null,2));
 expect(audit.summary.event.total).toBe(65);
 expect(audit.summary.event.translated).toBeGreaterThanOrEqual(56);
 expect(audit.summary.reward.translated).toBe(302);
 expect(audit.summary.text.translated).toBe(1730);
 expect(audit.missing.filter(term=>term.kind!=="event"),"untranslated catalog reference text or reward variant").toEqual([]);
 // Explicit residual inventory: a title cannot silently regress to English.
 expect(audit.missing.filter(term=>term.kind==="event").map(term=>term.id).sort()).toEqual(["city-development","hero-rally","plan-your-city","return-to-tundra","romance-season","shining-city-pack","silver-shell-events","trial-event","trusted-chief"]);
 expect(audit.entries.some(t=>t.kind==="reward"&&t.id==="meat"&&t.source==="100K Meat (Secured)")).toBe(true);
 expect(new Set(audit.entries.map(t=>JSON.stringify([t.kind,t.id??"",t.source]))).size).toBe(audit.entries.length);
 expect(catalogCoverage(gameEvents,"en").missing).toEqual([]);
 expect(JSON.stringify(gameEvents)).toBe(original);

});

it("preserves exact catalog thresholds, time and reward variants in Russian",()=>{
 expect(gameCatalogText("Tier 69","ru")).toBe("Уровень 69");
 expect(gameCatalogText("Difficulty 31","ru")).toBe("Сложность 31");
 expect(gameCatalogText("Alliance points 44,000,000","ru")).toBe("Очки альянса: 44 000 000");
 expect(gameCatalogText("Personal points 187,500","ru")).toBe("Личные очки: 187 500");
 expect(gameCatalogText("Personal points 187,500","en")).toBe("Personal points 187,500");
 expect(gameCatalogText("Personal points 187,501","ru")).toBe("Personal points 187,501");
 expect(gameRewardName({itemId:"ressources-supply-chest",name:"10K Secured Resource Supply Chest"},"ru")).toBe("Сундук на 10 тыс. защищённых ресурсов");
 expect(gameRewardName({itemId:"ressources-supply-chest",name:"10K Resource Supply Chest"},"ru")).toBe("Сундук припасов на 10 тыс. ресурсов");
});

it("preserves growth event task quantities and source uncertainty",()=>{
 expect(gameCatalogText("Gather 15,000,000 ressources","ru")).toBe("Собрать 15 000 000 ресурсов");
 expect(gameCatalogText("Kill or wound 1 Lv. 11 troop","ru")).toBe("Убить или ранить 1 воина ур. 11");
 expect(gameCatalogText("0.5% chance from a Fire Crystal Chest","ru")).toBe("Вероятность получения из сундука с кристаллами огня: 0,5%");
 expect(gameCatalogText("General Speedups (140h total)","ru")).toBe("Общие ускорения (всего 140 ч.)");
 expect(gameCatalogText("Amounts are blurred in the source image","ru")).toBe("Количество на исходном изображении размыто");
 expect(gameCatalogText("Gather 15,000,000 ressources","en")).toBe("Gather 15,000,000 ressources");
 expect(gameCatalogText("Gather 16,000,000 ressources","ru")).toBe("Gather 16,000,000 ressources");
});

it("preserves seasonal reward variants, bilingual titles and exact source probabilities",()=>{
 expect(gameRewardName({itemId:"gem-of-enigma",name:"Gem of Enigma"},"ru")).toBe("Алмаз энигмы");
 expect(gameRewardName({itemId:"hero-s-sanctun",name:"Hero's Sanctum Lv. 2"},"ru")).toBe("Hero's Sanctum Lv. 2");
 expect(gameRewardName({itemId:"hero-s-sanctun",name:"Hero's Sanctum"},"ru")).toBe("Святилище героя");
 expect(gameCatalogText("4.37% chance","ru")).toBe("Вероятность 4,37%");
 expect(gameCatalogText("4.38% chance","ru")).toBe("4.38% chance");
 expect(gameTitle("ginas-revenge","Gina's Revenge","en")).toBe("Gina's Revenge");
 expect(gameSearchTitles("ginas-revenge","Gina's Revenge")).toContain("Месть Джины");
});

it("preserves merger task thresholds and castle reward conditions",()=>{
 expect(gameCatalogText("Gather 30,000,000 Resources","ru")).toBe("Собрать 30 000 000 ресурсов");
 expect(gameCatalogText("Personal points over 3,410,000","ru")).toBe("Личные очки: более 3 410 000");
 expect(gameCatalogText("30/30. Supreme President: 50/50. Contents are not stated in text.","ru")).toBe("30/30. Верховный президент: 50/50. Содержимое в тексте не указано.");
 expect(gameCatalogText("Personal points over 3,410,001","ru")).toBe("Personal points over 3,410,001");
 expect(gameCatalogText("Gather 30,000,000 Resources","en")).toBe("Gather 30,000,000 Resources");
 expect(gameRewardName({itemId:"pocket-watch",name:"Pocket Watch"},"ru")).toBe("Карманные часы");
 expect(gameRewardName({itemId:"pocket-watch",name:"Pocket Watch (2h)"},"ru")).toBe("Pocket Watch (2h)");
});

it("preserves league rewards, returning-player thresholds and source fallbacks",()=>{
 expect(gameCatalogText("Gather Resources: 15,000,000","ru")).toBe("Сбор ресурсов: 15 000 000");
 expect(gameCatalogText("Gather Resources: 15,000,001","ru")).toBe("Gather Resources: 15,000,001");
 expect(gameCatalogText("Gather Resources: 15,000,000","en")).toBe("Gather Resources: 15,000,000");
 expect(gameRewardName({itemId:"enhancement-xp-component-10",name:"Enhancement XP Component (10)"},"ru")).toBe("Компонент усиления опыта (10 очков)");
 expect(gameRewardName({itemId:"enhancement-xp-component-10",name:"10 Enhancement XP Component"},"ru")).toBe("Компонент усиления опыта (10 очков)");
 expect(gameRewardName({itemId:"enhancement-xp-component-10",name:"Enhancement XP Component (10)"},"en")).toBe("Enhancement XP Component (10)");
 expect(gameRewardName({itemId:"enhancement-xp-component-100",name:"Enhancement XP Component (100)"},"ru")).toBe("Компонент усиления опыта (100 очков)");
 expect(gameRewardName({itemId:"enhancement-xp-component-100",name:"100 Enhancement XP Component"},"ru")).toBe("Компонент усиления опыта (100 очков)");
 expect(gameRewardName({itemId:"enhancement-xp-component-100",name:"Enhancement XP Component (100)"},"en")).toBe("Enhancement XP Component (100)");
 expect(gameRewardName({itemId:"enhancement-xp-component-10",name:"Enhancement XP Component (11)"},"ru")).toBe("Enhancement XP Component (11)");
});

it("localizes decoration namespace and exact level variants without changing unknown levels",()=>{
 expect(gameRewardName({decorationId:"hero-s-sanctun",name:"Hero's Sanctum"},"ru")).toBe("Святилище героя");
 expect(gameRewardName({decorationId:"hero-s-sanctun",name:"Hero's Sanctum Lv. 1"},"ru")).toBe("Святилище героя ур. 1");
 expect(gameRewardName({decorationId:"hero-s-sanctun",name:"Hero's Sanctum Lv. 2"},"ru")).toBe("Hero's Sanctum Lv. 2");
 expect(gameRewardName({decorationId:"hero-s-sanctun",name:"Hero's Sanctum Lv. 1"},"en")).toBe("Hero's Sanctum Lv. 1");
 expect(gameRewardName({decorationId:"cannon",name:"Lv.1 Cannon"},"ru")).toBe("Пушка ур. 1");
 expect(gameRewardName({decorationId:"cannon",name:"Lv.2 Cannon"},"ru")).toBe("Lv.2 Cannon");
 expect(gameRewardName({name:"Hero XP"},"ru")).toBe("Опыт героя");
 expect(gameRewardName({itemId:"warhymn-testament",name:"Warhymn Testament"},"ru")).toBe("Боевой завет");
 expect(gameCatalogText("Warhymn Testaments","ru")).toBe("Боевые заветы");
});
