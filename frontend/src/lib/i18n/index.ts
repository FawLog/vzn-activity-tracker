import {useSyncExternalStore} from "react";
import type {ru} from "./ru";
import type {Reward} from "../event-rewards";

export const languages={en:{name:"English",dir:"ltr"},ru:{name:"Русский",dir:"ltr"}} as const;
export type Locale=keyof typeof languages;
export type MessageKey=keyof typeof ru;
type Values=Readonly<Record<string,string|number>>;
type Dictionary=Readonly<Record<string,string>>;
export interface LocalePack{
 messages:Dictionary;
 catalogText?:Dictionary;
 rewardName?:(reward:Pick<Reward,"name"|"itemId"|"decorationId">)=>string|undefined;
}
// One lazy entry per non-English language. English uses canonical source messages.
// The small event-name search index is deliberately separate so both names remain searchable.
const loaders:Record<Exclude<Locale,"en">,()=>Promise<{pack:LocalePack}>>={
 ru:()=>import("./locales/ru-pack")
};
const packs:Partial<Record<Locale,LocalePack>>={en:{messages:{}}};
const pending:Partial<Record<Locale,Promise<LocalePack>>>={};
export function localePack(language:Locale):LocalePack|undefined{return packs[language]}
export function loadLocale(language:Locale):Promise<LocalePack>{
 const cached=packs[language];if(cached)return Promise.resolve(cached);
 const active=pending[language];if(active)return active;
 if(language==="en")return Promise.resolve(packs.en!);
 const loading=loaders[language]().then(({pack})=>{packs[language]=pack;return pack}).finally(()=>{delete pending[language]});
 pending[language]=loading;return loading;
}
export const LOCALE_KEY="vzn.locale";
export function isLocale(value:unknown):value is Locale{return typeof value==="string"&&Object.hasOwn(languages,value)}
export function chooseLocale(stored:unknown,preferred:readonly string[]):Locale{
 if(isLocale(stored))return stored;
 for(const tag of preferred){const base=tag.toLowerCase().split("-")[0];if(isLocale(base))return base}
 return "en";
}
function initialLocale():Locale{
 let stored:string|null=null;
 try{stored=typeof localStorage==="undefined"?null:localStorage.getItem(LOCALE_KEY)}catch{/* storage can be disabled */}
 return chooseLocale(stored,typeof navigator==="undefined"?[]:navigator.languages??[navigator.language]);
}
let locale:Locale="en";
let revision=0;
const listeners=new Set<()=>void>();
const subscribe=(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}};
export const getLocale=()=>locale;
export function applyDocumentLocale(){if(typeof document!=="undefined"){document.documentElement.lang=locale;document.documentElement.dir=languages[locale].dir}}
async function activateLocale(next:Locale,persist:boolean):Promise<boolean>{
 if(!isLocale(next))return false;
 const request=++revision;
 try{if(!packs[next])await loadLocale(next)}catch{return false}
 // A slow chunk must not override a more recent language choice.
 if(request!==revision)return false;
 if(persist){try{localStorage.setItem(LOCALE_KEY,next)}catch{/* preference still works for this tab */}}
 const changed=locale!==next;
 locale=next;applyDocumentLocale();
 if(changed)listeners.forEach(listener=>listener());
 return true;
}
export const setLocale=(next:Locale)=>activateLocale(next,true);
export async function initializeLocale(){
 // On failure keep the usable English interface and the stored preference for retry.
 await activateLocale(initialLocale(),false);
 applyDocumentLocale();
}
export function useLocale(){return useSyncExternalStore(subscribe,getLocale,()=> "en" as Locale)}
export function translateLabel(source:string,values:Values={},language:Locale=locale):string{
 const dictionary=packs[language]?.messages;
 const template=dictionary&&Object.hasOwn(dictionary,source)?dictionary[source]:source;
 return template.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g,(token,key:string)=>Object.hasOwn(values,key)?String(values[key]):token);
}
export function t(key:MessageKey,values:Values={},language:Locale=locale){return translateLabel(key,values,language)}
export function plural(n:number,forms:Partial<Record<Intl.LDMLPluralRule,string>>,language:Locale=locale){
 return forms[new Intl.PluralRules(language).select(n)]??forms.other??"";
}
