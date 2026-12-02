import {getLocale,t,translateLabel,type Locale,type MessageKey} from "./index";
const detailTemplates:readonly MessageKey[]=["Resolve missing planned Bear forecasts before finalizing: {details}","Record and link all planned cycle sessions before finalizing: {details}","Resolve missing or duplicate positions in the reviewed Foundry ranking: {details}","Reconfirm registration mail counts before finalizing: {details}","Import personal results or explicitly verify an empty ranking: {details}","Resolve ranking rows with missing points: {details}","Resolve invalid or duplicate personal ranking positions: {details}","Positive trap evidence conflicts with a recorded exception: {details}","Reviewed home conflicts with historical membership: {details}"];
export function displayError(message:string,locale:Locale=getLocale()):string{
 if(locale==="en")return message;
 const prefix="Battle results without registration: ";
 const suffix=". Check the original registration list and reconcile before publishing";
 if(message.startsWith(prefix)&&message.endsWith(suffix)){
  return t("Battle results without registration: {details}. Check the original registration list and reconcile before publishing",{details:message.slice(prefix.length,-suffix.length)},locale);
 }
 for(const key of detailTemplates){
  const start=key.slice(0,-"{details}".length);
  if(message.startsWith(start)&&message.length>start.length)return t(key,{details:message.slice(start.length)},locale);
 }
 return translateLabel(message,{},locale);
}
