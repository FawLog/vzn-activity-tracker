import {Languages} from "lucide-react";
import {languages,isLocale,setLocale,t,useLocale} from "../lib/i18n";
export function LanguageSwitcher(){
 const locale=useLocale();
 return <label className="language-switcher"><Languages size={17} aria-hidden="true"/><span>{t("Language")}</span><select aria-label={t("Language")} value={locale} onChange={e=>{if(isLocale(e.target.value))setLocale(e.target.value)}}>{Object.entries(languages).map(([id,language])=><option key={id} value={id} lang={id}>{language.name}</option>)}</select></label>;
}
