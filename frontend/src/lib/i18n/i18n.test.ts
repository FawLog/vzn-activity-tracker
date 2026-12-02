import {afterEach,beforeAll,expect,it} from "vitest";
import {chooseLocale,getLocale,setLocale,loadLocale,localePack,t,translateLabel,plural,LOCALE_KEY} from "./index";
import {gameTitle,gameSearchTitles} from "./game-terms";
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

import {displayError} from "./errors";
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
 expect(gameTitle("vault-of-enigma","Vault of Enigma","ru")).toBe("Vault of Enigma");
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
