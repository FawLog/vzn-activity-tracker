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
 const http=/^WhiteoutStats returned HTTP (\d{3})$/.exec(message);
 if(http)return t("WhiteoutStats returned HTTP {code}",{code:http[1]},locale);
 const mismatch=/^Alliance identity mismatch: expected ([^\r\n]+?), received ([^\r\n]+)$/.exec(message);
 if(mismatch)return t("Alliance identity mismatch: expected {expected}, received {received}",{expected:mismatch[1],received:mismatch[2]},locale);
 return translateLabel(message,{},locale);
}

export function displayFeedback(message:string,locale:Locale=getLocale()):string{
 if(locale==="en")return message;
 const sync=/^(Initial roster import|Sync complete): (\d+) found, (\d+) added, (\d+) updated\.$/.exec(message);
 if(sync)return t(sync[1]==="Initial roster import"?"Initial roster import: {found} found, {added} added, {updated} updated.":"Sync complete: {found} found, {added} added, {updated} updated.",{found:sync[2],added:sync[3],updated:sync[4]},locale);
 return displayError(message,locale);
}
