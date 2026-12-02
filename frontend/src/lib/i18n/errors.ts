import {gameCatalogText} from "./game-catalog-text";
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
 const imported=/^Imported (\d+) players into draft\. Review before publishing\.$/.exec(message);
 if(imported)return t("Imported {count} players into draft. Review before publishing.",{count:imported[1]},locale);
 const saved=/^Imported (\d+) players and saved draft\. (Registration saved\. Confirm both legions together at publication\.|Review before publishing\.)$/.exec(message);
 if(saved)return t("Imported {count} players and saved draft. ",{count:saved[1]},locale)+translateLabel(saved[2],{},locale);
 for(const prefix of ["Imported Canyon battle summary and saved draft. ","Imported Foundry battle summary and saved draft. "] as const){if(message.startsWith(prefix)){const suffix=message.slice(prefix.length);if(suffix==="Review before publishing."||suffix==="Registration saved. Confirm both legions together at publication.")return t(prefix,{},locale)+translateLabel(suffix,{},locale)}}
 return displayError(message,locale);
}

// Canonical review diagnostics are localized only at the display boundary.
export function displayReview(message:string,locale:Locale=getLocale()):string{
 if(locale==="en")return message;
 const registration=/^(\d+)\/(\d+|—) main · (\d+)\/(\d+|—) substitutes$/.exec(message);
 if(registration)return t("{main}/{expectedMain} main · {sub}/{expectedSub} substitutes",{main:registration[1],expectedMain:registration[2],sub:registration[3],expectedSub:registration[4]},locale);
 const scores=/^(\d+) scores · (\d+) positive$/.exec(message);
 if(scores)return t("{count} scores · {positive} positive",{count:scores[1],positive:scores[2]},locale);
 const counts:readonly [RegExp,MessageKey][]=[[/^(\d+) results without registration$/,"{count} results without registration"],[/^(\d+) ranking rows missing points$/,"{count} ranking rows missing points"],[/^Complete all (\d+) positions in the reviewed ranking$/,"Complete all {count} positions in the reviewed ranking"],[/^(\d+) present without positive points$/,"{count} present without positive points"]];
 for(const [pattern,key] of counts){const match=pattern.exec(message);if(match)return t(key,{count:match[1]},locale)}
 const details:readonly MessageKey[]=["Record missing traps: {details}.","Resolve missing forecasts in Calendar: {details}.","Link and confirm scheduled traps in Calendar: {details}.","Resolve recorded sessions for cancelled traps: {details}.","Record participants for {details}.","Positive evidence conflicts with a recorded exception: {details}. Correct the session first.","Historical home changed for {details}. Reconcile the previous review."];
 for(const key of details){const [prefix,suffix]=key.split("{details}");if(message.startsWith(prefix)&&message.endsWith(suffix)&&message.length>prefix.length+suffix.length){let value=message.slice(prefix.length,message.length-suffix.length);if(key.startsWith("Record missing traps:")||key.includes("in Calendar:")||key.startsWith("Resolve recorded sessions")||key.startsWith("Record participants for "))value=value.split(", ").map(label=>displayTrap(label,locale)).join(", ");return t(key,{details:value},locale)}}
 return displayError(message,locale);
}
export function displayTrap(label:string,locale:Locale=getLocale()):string{
 const match=/^Trap ([1-9]|[12][0-9]|30)$/.exec(label);
 return match?t("Trap {number}",{number:match[1]},locale):label;
}

// The filename prefix is supplied from actual selected files, not guessed from raw OCR.
// Raw OCR, exported diagnostics and all parser inputs remain untouched.
export function displayOcrWarning(message:string,files:readonly string[]=[],locale:Locale=getLocale()):string{
 if(locale==="en")return message;
 const filename=[...files].sort((a,b)=>b.length-a.length).find(name=>message.startsWith(name+": "));
 const value=filename?message.slice(filename.length+2):message;
 const pairs:readonly [RegExp,MessageKey,string,string][]=[
 [/^In-game combatant list: (\d+) of (\d+) role anchors read\. Verify the final roster and both role counts\.$/,"In-game combatant list: {rows} of {total} role anchors read. Verify the final roster and both role counts.","rows","total"],
 [/^Personal results: (\d+) rows including (\d+) explicit zeros\. Review all matches\.$/,"Personal results: {rows} rows including {zeros} explicit zeros. Review all matches.","rows","zeros"],
 [/^Bear damage rows: (\d+) of (\d+) detected non-zero damage anchors; verify against the screenshot\.$/,"Bear damage rows: {rows} of {total} detected non-zero damage anchors; verify against the screenshot.","rows","total"],
 [/^Registration rows: (\d+) of (\d+) detected rank anchors; verify against the screenshot\.$/,"Registration rows: {rows} of {total} detected rank anchors; verify against the screenshot.","rows","total"]];
 let translated=displayError(value,locale);
 for(const [pattern,key,a,b] of pairs){const match=pattern.exec(value);if(match){translated=t(key,{[a]:match[1],[b]:match[2]},locale);break}}
 const single:readonly [RegExp,MessageKey,string][]=[
 [/^Rank (\d+): nickname unreadable; select the player manually\.$/,"Rank {rank}: nickname unreadable; select the player manually.","rank"],
 [/^Rank (\d+): points unreadable; enter the visible score manually\.$/,"Rank {rank}: points unreadable; enter the visible score manually.","rank"],
 [/^Incomplete or ambiguous registration row near y=(\d+)$/,"Incomplete or ambiguous registration row near y={y}","y"],
 [/^Skipped incomplete combatant row near y=(\d+): missing or ambiguous nickname\.$/,"Skipped incomplete combatant row near y={y}: missing or ambiguous nickname.","y"],
 [/^Conflicting screenshot metadata: (.+); verify and enter it manually\.$/,"Conflicting screenshot metadata: {details}; verify and enter it manually.","details"],
 [/^Skipped zero\/unranked row: (.+)$/,"Skipped zero/unranked row: {details}","details"],
 [/^Unreadable damage row: (.+)$/,"Unreadable damage row: {details}","details"],
 [/^Cannot associate damage with a nickname: (.+)$/,"Cannot associate damage with a nickname: {details}","details"],
 [/^Unreadable missions ratio: (.+)$/,"Unreadable missions ratio: {details}","details"],
 [/^Invalid missions ratio: (.+)$/,"Invalid missions ratio: {details}","details"],
 [/^Cannot associate missions and points: (.+)$/,"Cannot associate missions and points: {details}","details"]];
 for(const [pattern,key,k] of single){const match=pattern.exec(value);if(match){translated=t(key,{[k]:match[1]},locale);break}}
 return filename?filename+": "+translated:translated;
}

// Display-only adaptation of the canonical countdown; dates and schedule logic stay unchanged.
export function displayUpcomingTiming(message:string,locale:Locale=getLocale()):string{
 if(locale==="en")return message;
 const dateOnly=/^In (\d+)d · time not set$/.exec(message);
 if(dateOnly)return t("In {days}d · time not set",{days:dateOnly[1]},locale);
 const days=/^In (\d+)d (\d+)h$/.exec(message);
 if(days)return t("In {days}d {hours}h",{days:days[1],hours:days[2]},locale);
 const hours=/^In (\d+)h (\d+)m$/.exec(message);
 if(hours)return t("In {hours}h {minutes}m",{hours:hours[1],minutes:hours[2]},locale);
 const minutes=/^In (\d+)m$/.exec(message);
 if(minutes)return t("In {minutes}m",{minutes:minutes[1]},locale);
 return translateLabel(message,{},locale);
}

// Avatar comparison keeps its original diagnostic in state; only the UI is localized.
export function displayAvatarFeedback(message:string,locale:Locale=getLocale()):string{
 if(locale==="en")return message;
 const match=/^(.*) Compared (\d+) of (\d+) roster profiles\.$/.exec(message);
 if(match)return displayError(match[1],locale)+" "+t("Compared {count} of {total} roster profiles.",{count:match[2],total:match[3]},locale);
 return displayError(message,locale);
}

// Reference stage names and day counters are display-only; canonical schedule math is unchanged.
export function displayStageName(message:string,locale:Locale=getLocale()):string{
 if(locale==="en")return message;
 const stage=/^Stage (\d+(?:-\d+)?)$/.exec(message);
 return stage?t("Stage {id}",{id:stage[1]},locale):gameCatalogText(message,locale);
}
export function displayEventDay(message:string|null,locale:Locale=getLocale()):string|null{
 if(message===null||locale==="en")return message;
 const match=/^Day (\d+) of (\d+)$/.exec(message);
 return match?t("Day {day} of {total}",{day:match[1],total:match[2]},locale):message;
}

// Display the existing elapsed-time format without changing the observation timestamps.
export function displayElapsed(message:string,locale:Locale=getLocale()):string{
 if(locale==="en")return message;
 if(message==="<1m")return t("<1m",{},locale);
 const match=/^(\d+)(m|h)$/.exec(message);
 return match?t(match[2]==="m"?"{count}m":"{count}h",{count:match[1]},locale):message;
}
// Calendar session identifiers remain canonical; only labels are localized.
export function displayCalendarSession(key:string,locale:Locale=getLocale()):string{
 const raw=key.replaceAll("_"," ");
 if(locale==="en")return raw;
 if(key==="legion_1"||key==="legion_2")return t(key==="legion_1"?"Legion 1":"Legion 2",{},locale);
 const match=/^trap_([1-9]|[12][0-9]|30)$/.exec(key);
 return match?t("Trap {number}",{number:match[1]},locale):raw;
}

// The planner produces canonical warnings. Localize only their rendered text.
export function displayScheduleWarning(message:string,locale:Locale=getLocale()):string{
 if(locale==="en")return message;
 const day=/^Anchor weekday differs from the game reference \((Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\)\.$/i.exec(message);
 if(day){const label=day[1][0].toUpperCase()+day[1].slice(1).toLowerCase();return t("Anchor weekday differs from the game reference ({day}).",{day:translateLabel(label,{},locale)},locale)}
 const time=/^Anchor time differs from the game reference \((\d{2}:\d{2}) UTC\)\.$/.exec(message);
 if(time)return t("Anchor time differs from the game reference ({time} UTC).",{time:time[1]},locale);
 const unlock=/^Anchor is earlier than the reference unlock day (\d+)\. Verify availability in game\.$/.exec(message);
 if(unlock)return t("Anchor is earlier than the reference unlock day {day}. Verify availability in game.",{day:unlock[1]},locale);
 const slots=/^Choose a local time slot: (\d{2}:\d{2}(?:, \d{2}:\d{2})*) UTC\. The schedule represents one selected slot\.$/.exec(message);
 if(slots)return t("Choose a local time slot: {slots} UTC. The schedule represents one selected slot.",{slots:slots[1]},locale);
 return gameCatalogText(message,locale);
}
