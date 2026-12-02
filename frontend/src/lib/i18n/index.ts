import {useSyncExternalStore} from "react";
import {ru} from "./ru";

export const languages={en:{name:"English",dir:"ltr"},ru:{name:"Русский",dir:"ltr"}} as const;
export type Locale=keyof typeof languages;
export type MessageKey=keyof typeof ru;
type Values=Readonly<Record<string,string|number>>;
const dictionaries:Partial<Record<Locale,Readonly<Record<string,string>>>>={ru};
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
let locale=initialLocale();
const listeners=new Set<()=>void>();
const subscribe=(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener)}};
export const getLocale=()=>locale;
export function applyDocumentLocale(){if(typeof document!=="undefined"){document.documentElement.lang=locale;document.documentElement.dir=languages[locale].dir}}
export function setLocale(next:Locale){
 if(!isLocale(next))return;
 try{localStorage.setItem(LOCALE_KEY,next)}catch{/* preference still works for this tab */}
 if(locale===next)return;
 locale=next;applyDocumentLocale();listeners.forEach(listener=>listener());
}
export function useLocale(){return useSyncExternalStore(subscribe,getLocale,()=> "en" as Locale)}
export function translateLabel(source:string,values:Values={},language:Locale=locale):string{
 const dictionary=dictionaries[language];
 const template=dictionary&&Object.hasOwn(dictionary,source)?dictionary[source]:source;
 return template.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g,(token,key:string)=>Object.hasOwn(values,key)?String(values[key]):token);
}
export function t(key:MessageKey,values:Values={},language:Locale=locale){return translateLabel(key,values,language)}
export function plural(n:number,forms:Partial<Record<Intl.LDMLPluralRule,string>>,language:Locale=locale){
 return forms[new Intl.PluralRules(language).select(n)]??forms.other??"";
}
