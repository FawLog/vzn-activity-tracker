import {localePack,translateLabel,type Locale} from "./index";
export function gameCatalogText(source:string,locale:Locale):string{
 const dictionary=localePack(locale)?.catalogText;
 return dictionary&&Object.hasOwn(dictionary,source)?dictionary[source]:translateLabel(source,{},locale);
}
