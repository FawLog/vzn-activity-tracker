import {Languages} from "lucide-react";
import {useState} from "react";
import {languages,isLocale,setLocale,t,useLocale} from "../lib/i18n";
export function LanguageSwitcher(){
 const locale=useLocale();
 const [loading,setLoading]=useState(false);
 const [failed,setFailed]=useState(false);
 async function change(value:string){
  if(!isLocale(value))return;
  setLoading(true);setFailed(false);
  try{setFailed(!await setLocale(value))}finally{setLoading(false)}
 }
 return <div><label className="language-switcher"><Languages size={17} aria-hidden="true"/><span>{t("Language")}</span><select aria-label={t("Language")} value={locale} disabled={loading} onChange={e=>void change(e.target.value)}>{Object.entries(languages).map(([id,language])=><option key={id} value={id} lang={id}>{language.name}</option>)}</select></label>{loading&&<small role="status">{t("Loading language…")}</small>}{failed&&<small role="alert">{t("Could not load the language. Reload the page and try again.")}</small>}</div>;
}
