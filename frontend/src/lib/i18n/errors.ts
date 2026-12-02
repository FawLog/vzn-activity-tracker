import {getLocale,t,translateLabel,type Locale} from "./index";
export function displayError(message:string,locale:Locale=getLocale()):string{
 if(locale==="en")return message;
 const prefix="Battle results without registration: ";
 const suffix=". Check the original registration list and reconcile before publishing";
 if(message.startsWith(prefix)&&message.endsWith(suffix)){
  return t("Battle results without registration: {details}. Check the original registration list and reconcile before publishing",{details:message.slice(prefix.length,-suffix.length)},locale);
 }
 return translateLabel(message,{},locale);
}
