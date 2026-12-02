import {afterEach,beforeAll,expect,it} from "vitest";
import {chooseLocale,getLocale,setLocale,loadLocale,localePack,t,translateLabel,plural,LOCALE_KEY} from "./index";
import {gameTitle,gameSearchTitles,gameTitleStatus,hasGameTitle} from "./game-terms";
import {ru} from "./ru";
beforeAll(async()=>{await loadLocale("ru")});
afterEach(async()=>{await setLocale("en");localStorage.removeItem(LOCALE_KEY)});
it("prefers explicit supported locale, then browser preferences, otherwise English",()=>{
 expect(chooseLocale("en",["ru-RU"])).toBe("en");
 expect(chooseLocale("invalid",["de-DE","ru-RU"])).toBe("ru");
 expect(chooseLocale(null,["de-DE"])).toBe("en");
});
it("persists preferences, updates document language and preserves unknown data",async()=>{
 await setLocale("ru");expect(getLocale()).toBe("ru");expect(localStorage.getItem(LOCALE_KEY)).toBe("ru");
 expect(document.documentElement.lang).toBe("ru");expect(t("Overview")).toBe("Обзор");
 expect(translateLabel("VZN-4284")).toBe("VZN-4284");
 expect(t("Message {n} of {total}",{n:2,total:3})).toBe("Сообщение 2 из 3");
 expect(gameTitle("bear-hunt","Bear Hunt","ru")).toBe("Охота на зверя");
 expect(gameTitle("unknown","Original","ru")).toBe("Original");
 expect(gameSearchTitles("canyon-clash","Canyon Clash")).toEqual(["Canyon Clash","Битва в каньоне"]);
 await setLocale("en");expect(t("Overview")).toBe("Overview");
});
it("keeps all interpolation placeholders in both languages",()=>{
 for(const [key,value] of Object.entries(ru)){expect(value.trim().length).toBeGreaterThan(0);expect(value.match(/\{\w+\}/g)?.sort()??[]).toEqual(key.match(/\{\w+\}/g)?.sort()??[])}
 expect([1,2,5,21].map(n=>plural(n,{one:"игрок",few:"игрока",many:"игроков",other:"игрока"},"ru"))).toEqual(["игрок","игрока","игроков","игрок"]);
});

import {gameCatalogText} from "./game-catalog-text";
import {gameEvents} from "../game-event-catalog";
it("translates pinned reference descriptions for core events, preserving original English",()=>{
 for(const id of ["alliance-championship","alliance-mobilization","alliance-showdown","bear-hunt","canyon-clash","crazy-joe","foundry-battle","svs-state-of-power"]){const event=gameEvents.find(e=>e.id===id)!;expect(gameCatalogText(event.description,"en")).toBe(event.description);expect(gameCatalogText(event.description,"ru")).not.toBe(event.description);}
 expect(gameCatalogText("Unreviewed source content","ru")).toBe("Unreviewed source content");
});

import {displayError,displayFeedback,displayReview,displayTrap,displayOcrWarning,displayUpcomingTiming,displayAvatarFeedback,displayStageName,displayEventDay,displayElapsed,displayCalendarSession,displayScheduleWarning} from "./errors";
it("localizes the server conflict only at the display boundary, retaining original player identity",()=>{
 const raw="Battle results without registration: legion_1: Alice (FID 12345). Check the original registration list and reconcile before publishing";
 expect(displayError(raw,"en")).toBe(raw);
 expect(displayError(raw,"ru")).toContain("Alice (FID 12345)");
 expect(displayError(raw,"ru")).toContain("Результаты битвы без регистрации:");
 expect(displayError("Unrecognized server diagnostic","ru")).toBe("Unrecognized server diagnostic");
});

it("deduplicates locale pack loading and keeps the selected locale independent of preload",async()=>{
 const original=getLocale();
 const [one,two]=await Promise.all([loadLocale("ru"),loadLocale("ru")]);
 expect(one).toBe(two);expect(localePack("ru")).toBe(one);
 expect(getLocale()).toBe(original);
 const first=setLocale("ru"),last=setLocale("en");
 await Promise.all([first,last]);expect(getLocale()).toBe("en");expect(localStorage.getItem(LOCALE_KEY)).toBe("en");
});

it("uses reviewed descriptive translations for the next group of pinned event summaries",()=>{
 for(const id of ["armament-competition","beast-whisperer","brothers-in-arms","city-development","crystal-reactivation-2","deadshot","defeat-nearby-beasts","develop-new-tech-2","develop-new-tech","dreamscape-memory","fishing-tournament","flame-and-fang","frostdragon-tyrant","frostfire-mine","frosty-fortune-skin-event","ginas-revenge","grow-your-heroes","hall-of-chief","hall-of-heroes","hero-rally","heros-mission","home-beyond","icefire-warhymn-league","journey-of-light"] ){
  const event=gameEvents.find(e=>e.id===id)!;expect(gameCatalogText(event.description,"en")).toBe(event.description);expect(gameCatalogText(event.description,"ru"),id).not.toBe(event.description);
 }
});

it("covers every pinned event description in Russian without altering the English source",()=>{
 expect(gameEvents).toHaveLength(65);
 for(const event of gameEvents){expect(gameCatalogText(event.description,"en"),event.id).toBe(event.description);expect(gameCatalogText(event.description,"ru"),event.id).not.toBe(event.description)}
});

it("does not confuse different event IDs with similar enigma themes",()=>{
 expect(gameTitle("frosty-fortune-skin-event","Frosty Fortune","ru")).toBe("Морозное сокровище");
 expect(gameTitle("vault-of-enigma","Vault of Enigma","ru")).toBe("Хранилище энигмы");
 expect(gameTitleStatus("vault-of-enigma","ru")).toBe("community");
 expect(gameTitle("vault-of-enigma","Vault of Enigma","en")).toBe("Vault of Enigma");
 expect(gameTitle("vision-of-dawn","Vision of Dawn","ru")).toBe("Блики зари");
});

it("localizes exact server diagnostics without altering raw API values or unknown errors",()=>{
 expect(displayError("Invalid credentials","ru")).toBe("Неверные учётные данные");
 expect(displayError("Invalid credentials","en")).toBe("Invalid credentials");
 expect(displayError("Calendar entry changed; reload before saving","ru")).toBe("Запись календаря изменилась; обновите данные перед сохранением");
 expect(displayError("Reviewed home conflicts with historical membership: 0012345","ru")).toBe("Проверенный домашний альянс противоречит историческому членству: 0012345");
 expect(displayError("Reviewed home conflicts with historical membership: 0012345","en")).toBe("Reviewed home conflicts with historical membership: 0012345");
 expect(displayError("Reviewed home conflicts with historical membership: ","ru")).toBe("Reviewed home conflicts with historical membership: ");
 expect(displayError("Resolve missing planned Bear forecasts before finalizing: trap_1, trap_2","ru")).toContain("trap_1, trap_2");
 expect(displayError("Unknown API diagnostic: {name}","ru")).toBe("Unknown API diagnostic: {name}");
 expect(t("Disable {username} and revoke all personal sessions?",{username:"VZN_Alice"},"ru")).toBe("Отключить аккаунт VZN_Alice и отозвать все его личные сессии?");
 expect(t("State {state} · Alliance ID {id}",{state:"0420",id:"0012345"},"ru")).toBe("Государство 0420 · ID альянса 0012345");
});

it("localizes synchronization feedback without altering counts, IDs or unrecognized diagnostics",()=>{
 const raw="Initial roster import: 100 found, 3 added, 97 updated.";
 expect(displayFeedback(raw,"ru")).toBe("Первичный импорт состава: найдено 100, добавлено 3, обновлено 97.");
 expect(displayFeedback(raw,"en")).toBe(raw);
 expect(displayFeedback("Sync complete: 0 found, 0 added, 0 updated.","ru")).toBe("Синхронизация завершена: найдено 0, добавлено 0, обновлено 0.");
 expect(displayFeedback("Initial roster import: unknown found, 3 added, 97 updated.","ru")).toBe("Initial roster import: unknown found, 3 added, 97 updated.");
 expect(displayError("WhiteoutStats returned HTTP 429","ru")).toBe("WhiteoutStats вернул HTTP 429");
 expect(displayError("Alliance identity mismatch: expected 00123, received 00456","ru")).toBe("Несовпадение ID альянса: ожидался 00123, получен 00456");
 expect(displayError("Alliance identity mismatch: expected 00123, received 00456","en")).toBe("Alliance identity mismatch: expected 00123, received 00456");
 expect(t("Archive {alliance}? Historical records will remain.",{alliance:"[VZN] Alpha"},"ru")).toBe("Архивировать [VZN] Alpha? Исторические записи сохранятся.");
});

it("localizes analytics evidence labels without changing eligibility counts or raw values",()=>{
 const values={positive:7,known:10,unknown:3};
 expect(t("{positive}/{known} known · {unknown} unknown",values,"en")).toBe("7/10 known · 3 unknown");
 expect(t("{positive}/{known} known · {unknown} unknown",values,"ru")).toBe("7/10 известных · неизвестно: 3");
 expect(translateLabel("Unresolved historical membership",{},"ru")).toBe("Неустановленное историческое членство");
 expect(translateLabel("Unrecognized evidence diagnostic",{},"ru")).toBe("Unrecognized evidence diagnostic");
 expect(t("{event} trend",{event:"[VZN] Alpha"},"ru")).toBe("Динамика: [VZN] Alpha");
});

it("localizes publication review diagnostics without rewriting names or evidence",()=>{
 const raw="3/30 main · 2/10 substitutes";
 expect(displayReview(raw,"en")).toBe(raw);
 expect(displayReview(raw,"ru")).toBe("Основные: 3/30 · запасные: 2/10");
 expect(displayReview("Record missing traps: Trap 1, Trap 3.","ru")).toBe("Запишите недостающие ловушки: Ловушка 1, Ловушка 3.");
 expect(displayReview("Positive evidence conflicts with a recorded exception: Trap 1, Alice. Correct the session first.","ru")).toBe("Подтверждённое участие противоречит записанному исключению: Trap 1, Alice. Сначала исправьте сессию.");
 expect(displayTrap("Trap 31","ru")).toBe("Trap 31");
 expect(displayReview("Unknown review diagnostic","ru")).toBe("Unknown review diagnostic");
 expect(t("No usable rows or report in: {files}. Remove or replace these screenshots before importing.",{files:"[VZN] Alpha.png"},"ru")).toContain("[VZN] Alpha.png");
});

it("localizes saved draft and OCR diagnostics without changing filenames or raw evidence",()=>{
 const raw="Imported 12 players into draft. Review before publishing.";
 expect(displayFeedback(raw,"en")).toBe(raw);
 expect(displayFeedback(raw,"ru")).toBe("В черновик импортировано игроков: 12. Проверьте перед публикацией.");
 expect(displayFeedback("Imported 0 players and saved draft. Review before publishing.","ru")).toBe("Импортировано игроков: 0. Черновик сохранён. Проверьте перед публикацией.");
 const warning="VZN:mail.png: Rank 5: nickname unreadable; select the player manually.";
 expect(displayOcrWarning(warning,["VZN:mail.png"],"en")).toBe(warning);
 expect(displayOcrWarning(warning,["VZN:mail.png"],"ru")).toBe("VZN:mail.png: Место 5: имя неразборчиво; выберите игрока вручную.");
 expect(displayOcrWarning("mail.png: Unreadable damage row: [VZN] Alpha 123",["mail.png"],"ru")).toBe("mail.png: Неразборчивая строка урона: [VZN] Alpha 123");
 expect(displayOcrWarning("mail.png: unknown provider text",["mail.png"],"ru")).toBe("mail.png: unknown provider text");
 expect(t("Legion",{},"ru")).toBe("Легион");
});

it("localizes countdowns without changing schedule values",()=>{
 expect(displayUpcomingTiming("In 2d 3h","en")).toBe("In 2d 3h");
 expect(displayUpcomingTiming("In 2d 3h","ru")).toBe("Через 2 дн. 3 ч");
 expect(displayUpcomingTiming("In 1h 0m","ru")).toBe("Через 1 ч 0 мин");
 expect(displayUpcomingTiming("In 5d · time not set","ru")).toBe("Через 5 дн. · время не указано");
 expect(displayUpcomingTiming("Unknown timer","ru")).toBe("Unknown timer");
});

it("preserves avatar comparison counts and unknown diagnostics",()=>{
 const raw="Possible image match. Compare both avatars and confirm the player manually. Compared 3 of 10 roster profiles.";
 expect(displayAvatarFeedback(raw,"en")).toBe(raw);
 expect(displayAvatarFeedback(raw,"ru")).toBe("Возможное совпадение изображений. Сравните оба аватара и подтвердите игрока вручную. Сравнено профилей состава: 3 из 10.");
 expect(displayAvatarFeedback("Unrecognized comparison error","ru")).toBe("Unrecognized comparison error");
 expect(gameTitle("lucky-wheel","Lucky Wheel","ru")).toBe("Колесо удачи");
 expect(gameSearchTitles("hall-of-chief","Hall of Chief")).toEqual(["Hall of Chief","Зал вождей"]);
 expect(gameTitle("lucky-wheel","Lucky Wheel","en")).toBe("Lucky Wheel");
});

it("localizes stage projections without changing canonical dates or unknown names",()=>{
 expect(displayEventDay("Day 2 of 6","ru")).toBe("День 2 из 6");
 expect(displayEventDay("Day 2 of 6","en")).toBe("Day 2 of 6");
 expect(displayEventDay(null,"ru")).toBeNull();
 expect(displayStageName("Stage 3-4","ru")).toBe("Этап 3-4");
 expect(displayStageName("Stage 3-4","en")).toBe("Stage 3-4");
 expect(displayStageName("Unreviewed stage","ru")).toBe("Unreviewed stage");
});

it("translates exact calendar, publication and OCR API validation messages without changing English or unknown variants",()=>{
 for(const [raw,translated] of [["Session changed; reload before publishing","Сессия изменилась; обновите данные перед публикацией"],["Calendar entry changed; reload before grouping","Запись календаря изменилась; обновите данные перед группировкой"],["OCR is busy; try again after the current image completes","Распознавание занято; повторите после обработки текущего изображения"],["Automatic renewal requires a 7–60 day cadence and the initial 60-day preview","Автоматическое продление требует интервала 7–60 дней и первоначального просмотра на 60 дней"],["Maximum 100 saved schedule templates per group","В группе можно сохранить не более 100 шаблонов расписания"],["Date range must be between 1 and 366 days","Диапазон дат должен составлять от 1 до 366 дней"],["Partial publication cannot attest absences or a complete roster","Частичная публикация не может подтверждать отсутствие игроков или полный состав"]]){expect(displayError(raw,"ru")).toBe(translated);expect(displayError(raw,"en")).toBe(raw)}
 expect(displayError("Maximum 101 saved schedule templates per group","ru")).toBe("Maximum 101 saved schedule templates per group");
 expect(displayError("Date range must be between 1 and 367 days","ru")).toBe("Date range must be between 1 and 367 days");
});

it("keeps the original and community title searchable",()=>{expect(gameSearchTitles("brothers-in-arms","Brothers in Arms")).toEqual(["Brothers in Arms","Братья по оружию"]);expect(gameTitle("brothers-in-arms","Brothers in Arms","en")).toBe("Brothers in Arms")});

it("keeps matched community translations separate from reference and original names",()=>{
 for(const [id,original,translated] of [["defeat-nearby-beasts","Defeat Nearby Beasts","Усмирение зверей"],["tundra-star","Tundra Star","Звезда тундры"],["vault-of-enigma","Vault of Enigma","Хранилище энигмы"],["working-overtime-2","Working Overtime","Сверхурочная работа"],["war-preparation","War Preparation","Подготовка к войне"],["stand-of-arms","Stand of Arms","Полная экипировка"],["grow-your-heroes","Grow Your Heroes","Взращивание героев"],["power-up","Power Up","Усиление"],["journey-of-light","Journey of Light","Путь света"],["develop-new-tech","Develop New Tech","Развитие технологий"],["develop-new-tech-2","Develop New Tech (2)","Развитие технологий (2)"],["crystal-reactivation-2","Crystal Reactivation","Реактивация кристаллов"],["heros-mission","Hero's Mission","Миссия героя"]]){
  expect(gameTitle(id,original,"ru")).toBe(translated);
  expect(gameTitle(id,original,"en")).toBe(original);
  expect(gameSearchTitles(id,original)).toEqual([original,translated]);
  expect(gameTitleStatus(id,"ru")).toBe("community");
  expect(gameTitleStatus(id,"en")).toBe("original");
 }
 expect(gameTitleStatus("foundry-battle","ru")).toBe("reference");
 expect(gameTitleStatus("unknown","ru")).toBe("original");
 expect(gameTitle("unknown","Original","ru")).toBe("Original");
 expect(hasGameTitle("toString","ru")).toBe(false);
 expect(gameTitle("toString","Unknown title","ru")).toBe("Unknown title");
 expect(gameSearchTitles("toString","Unknown title")).toEqual(["Unknown title"]);
});

it("preserves observation units, calendar identities, and English version status",()=>{
 expect(displayElapsed("<1m","ru")).toBe("менее 1 мин");
 expect(displayElapsed("13m","ru")).toBe("13 мин");
 expect(displayElapsed("24h","ru")).toBe("24 ч");
 expect(displayElapsed("24h","en")).toBe("24h");
 expect(displayElapsed("13d","ru")).toBe("13d");
 expect(displayCalendarSession("trap_2","ru")).toBe("Ловушка 2");
 expect(displayCalendarSession("trap_2","en")).toBe("trap 2");
 expect(displayCalendarSession("legion_1","ru")).toBe("Легион 1");
 expect(displayCalendarSession("legion_3","ru")).toBe("legion 3");
 expect(translateLabel("CI failed",{},"ru")).toBe("Проверки CI не пройдены");
 expect(translateLabel("CI failed",{},"en")).toBe("CI failed");
});

it("keeps the forecast action and region labels consistent without changing English wording",()=>{
 expect(t("State progression & forecast",{},"ru")).toBe(t("State progression and forecast",{},"ru"));
 expect(t("State progression & forecast",{},"en")).toBe("State progression & forecast");
});

it("translates compact weekday and recorded participation labels found during visual QA",()=>{
 for(const [en,ru] of [["Mon","Пн"],["Tue","Вт"],["Wed","Ср"],["Thu","Чт"],["Fri","Пт"],["Sat","Сб"],["Sun","Вс"],["Completed","Выполнено"],["Accepted","Принято"],["Attended","Участвовали"],["Scored","С результатами"]]){expect(translateLabel(en,{},"ru")).toBe(ru);expect(translateLabel(en,{},"en")).toBe(en)}
});

it("preserves source names and confidence for the additional community terms",()=>{
 for(const [id,original,translated] of [["beast-whisperer","Beast Whisperer","Заклинатель зверей"],["home-beyond","Home Beyond","Дом и за его пределами"],["symphony-of-change","Symphony of Change","Симфония перемен"],["tundra-games","Tundra Games","Игры тундры"]]){
  expect(gameTitle(id,original,"ru")).toBe(translated);
  expect(gameTitle(id,original,"en")).toBe(original);
  expect(gameSearchTitles(id,original)).toEqual([original,translated]);
  expect(gameTitleStatus(id,"ru")).toBe("community");
 }
 for(const key of ["Edit scheduled event","Hide advanced settings","Advanced settings","Save schedule","points"] as const){expect(t(key,{},"ru")).not.toBe(key);expect(t(key,{},"en")).toBe(key)}
});

it("preserves membership policy and decision display messages across locales",()=>{
 for(const [en,ru] of [["Officer-confirmed · automatic home changes paused","Подтверждено офицером · автоматическая смена домашнего альянса приостановлена"],["Automatic observation policy","Автоматическое определение по наблюдениям"],["No confirmed observation","Нет подтверждённых наблюдений"],["Confirm membership decision","Подтвердить решение о членстве"]]){expect(translateLabel(en,{},"ru")).toBe(ru);expect(translateLabel(en,{},"en")).toBe(en)}
});

it("localizes schedule reference diagnostics without changing source time or uncertainty",()=>{
 const raw="47.5 hours is a cooldown, not the alliance's chosen schedule.";
 expect(displayScheduleWarning(raw,"en")).toBe(raw);
 expect(displayScheduleWarning(raw,"ru")).toBe("47,5 часа — время восстановления, а не выбранное альянсом расписание.");
 expect(displayScheduleWarning("Anchor time differs from the game reference (13:00 UTC).","ru")).toContain("13:00 UTC");
 expect(displayScheduleWarning("Anchor is earlier than the reference unlock day 55. Verify availability in game.","ru")).toContain("55");
 expect(displayScheduleWarning("Choose a local time slot: 02:00, 13:00 UTC. The schedule represents one selected slot.","ru")).toContain("02:00, 13:00 UTC");
 expect(displayScheduleWarning("Unknown reference warning","ru")).toBe("Unknown reference warning");
});

it("uses owner-confirmed Hero Rally and distinguishes provisional event names",()=>{
 for(const [id,original,translated] of [["city-development","City Development","Развитие города"],["hero-rally","Hero Rally","Героический рейд"],["plan-your-city","Plan Your City","Планирование города"],["return-to-tundra","Return to Tundra","Возвращение в тундру"],["romance-season","Romance Season","Сезон романтики"],["shining-city-pack","Shining City Pack","Набор «Сияющий город»"],["silver-shell-events","Silver Shell Events","События серебряных ракушек"],["trial-event","Trial Event","Испытание"],["trusted-chief","Trusted Chief","Надёжный вождь"]]){
  expect(gameEvents.find(e=>e.id===id)?.name).toBe(original);
  expect(gameTitle(id,original,"ru")).toBe(translated);
  expect(gameTitle(id,original,"en")).toBe(original);
  expect(gameSearchTitles(id,original)).toEqual([original,translated]);
  expect(gameTitleStatus(id,"ru")).toBe(id==="hero-rally"?"reference":"provisional");
  expect(gameTitleStatus(id,"en")).toBe("original");
 }
});
