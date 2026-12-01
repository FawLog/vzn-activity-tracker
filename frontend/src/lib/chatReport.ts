import {eventName,type AnalyticsReport,type Counts} from "./analytics";
import {overallRows} from "./overall";

export type ReportFormat="compact"|"detailed";
export const CHAT_LIMIT=512;
// ASCII matches the measured in-game limit. UTF-8 bytes conservatively
// bound non-ASCII edits, including supplementary-plane characters.
export const chatLength=(text:string)=>new TextEncoder().encode(text).length;
const pct=(value:number|null|undefined)=>value==null?"N/A":value.toFixed(1).replace(/\.0$/,"")+"%";
const dateLabel=(date:string)=>date.slice(8,10)+"."+date.slice(5,7)+"."+date.slice(0,4);
const dayLabel=(date:string)=>date.slice(8,10)+"."+date.slice(5,7);
export function validReportRange(start:string,end:string,today:string){
 const valid=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 return valid(start)&&valid(end)&&start<=end&&end<=today&&(Date.parse(end)-Date.parse(start))/86400000<=365;
}
function known(c:Counts|undefined|null){
 if(!c||!c.known)return "N/A";
 return c.positive+"/"+c.known+" ("+pct(c.rate)+")"+(c.unknown+c.excused>0?" known":"");
}
function exceptions(c:Counts|undefined|null){
 return c?[c.unknown?c.unknown+" unknown":"",c.excused?c.excused+" excused":""].filter(Boolean).join(" | "):"";
}
function assigned(n:number|null|undefined,complete:boolean|undefined){return n==null?"N/A":String(n)+(complete?"":" recorded")}
// The saved selected roster is registration in VZN analytics; eligible is the historical primary roster.
function registered(p:AnalyticsReport["events"][number]["chat_participation"]){
 return p?.assigned==null||p.eligible===0?"N/A":p.assigned+"/"+p.eligible+(p.assignment_complete?"":" recorded");
}
function noShows(c:Counts|undefined){return c&&(c.known+c.excused)>0?String(c.negative)+(c.unknown?" confirmed":""):"N/A"}

export function buildChatReport(report:AnalyticsReport,format:ReportFormat){
 const blocks=["VZN Activity Report | "+dateLabel(report.start)+" - "+dateLabel(report.end)];
 for(const kind of ["bear_trap","alliance_championship","foundry","canyon"] as const){
  const events=report.events.filter(e=>e.event_type===kind&&e.occurred_on>=report.start&&e.occurred_on<=report.end).sort((a,b)=>a.occurred_on.localeCompare(b.occurred_on)||a.id.localeCompare(b.id));
  for(const e of events){
   const p=e.chat_participation;
   // Legacy ordinary-event aggregates may include unresolved homes.
   // Never substitute them for the stricter report projection.
   const heading=eventName(kind)+(events.length>1||kind==="bear_trap"?" "+dayLabel(e.occurred_on):"");
   const lines=[heading];
   if(kind==="bear_trap"){
    lines.push("Attended: "+known(p?.attendance)+(p&&!p.complete?" [partial]":""));
    if(p&&p.attendance?.known!==p.eligible)lines.push("Eligible: "+p.eligible);
    if(exceptions(p?.attendance))lines.push(exceptions(p?.attendance));
   }else if(kind==="alliance_championship"){
    lines.push("Registered: "+known(p?.registration));
    if(p&&p.registration?.known!==p.eligible)lines.push("Eligible: "+p.eligible);
    if(exceptions(p?.registration))lines.push(exceptions(p?.registration));
   }else{
    lines.push("Registered: "+registered(p),
      "Attended: "+known(p?.attendance),"No-shows: "+noShows(p?.attendance));
    if(exceptions(p?.attendance))lines.push(exceptions(p?.attendance));
    if(p?.conflicting_legions)lines.push("Conflicting assignments: "+p.conflicting_legions);
    if(p?.unassigned_present)lines.push("Unmatched attendance: "+p.unassigned_present);
    if(format==="detailed"){
     for(const key of ["legion_1","legion_2"] as const){
      const legion=p?.legions?.find(l=>l.key===key);
      const outcome=kind==="canyon"?(legion?.rank?({1:"1st place",2:"2nd place",3:"3rd place"} as const)[legion.rank]:"Unknown place"):(legion?.outcome==="victory"?"Victory":legion?.outcome==="defeat"?"Defeat":"Unknown");
      lines.push("Legion "+key.slice(-1)+" - "+outcome,
       "Registered: "+assigned(legion?.assigned,legion?.assignment_complete)+" | Attended: "+known(legion?.attendance));
      if(exceptions(legion?.attendance))lines.push(exceptions(legion?.attendance));
     }
    }
   }
   if(p?.unresolved_home)lines.push(p.unresolved_home+" unresolved home excluded");
   blocks.push(lines.join("\n"));
  }
 }
 if(blocks.length===1)blocks.push("No published activity in this period.");
 const o=report.chat_overall,rows=overallRows(report),scores=rows.flatMap(r=>r.score===null?[]:[r.score]);
 const average=scores.length?scores.reduce((a,b)=>a+b,0)/scores.length:null;
 blocks.push(["Overall activity","Members: "+(o?.members??"N/A"),"Active participants: "+(o?.active_participants??"N/A"),
  "Attended all eligible events: "+(o?.all_eligible_events??"N/A"),
  "Average Overall Score: "+pct(average)+(scores.length?" ("+scores.length+" scored)":"")].join("\n"));
 return blocks.join("\n\n");
}

// Whole event paragraphs first; then lines; finally code points for very
// long edits. Numbering is included in the bound, not added afterwards.
export function splitChatReport(text:string,limit=CHAT_LIMIT):string[]{
 if(!text.trim())return [];
 if(chatLength(text)<=limit)return [text];
 const digits=String(text.length).length,capacity=limit-(2*digits+4);
 if(capacity<4)throw new Error("Chat limit is too small");
 const chunks:string[]=[];
 let current="";
 function flush(){if(current){chunks.push(current);current=""}}
 function add(value:string,separator:string){
  const next=current?current+separator+value:value;
  if(chatLength(next)<=capacity){current=next;return}
  flush();
  if(chatLength(value)<=capacity){current=value;return}
  for(const line of value.split("\n")){
   if(chatLength(line)<=capacity){
    const candidate=current?current+"\n"+line:line;
    if(chatLength(candidate)>capacity)flush();
    current=current?current+"\n"+line:line;
   }else{
    flush();
    for(const char of line){if(chatLength(current+char)>capacity)flush();current+=char}
   }
  }
 }
 for(const block of text.split("\n\n"))add(block,"\n\n");
 flush();
 return chunks.map((chunk,i)=>"("+(i+1)+"/"+chunks.length+")\n"+chunk);
}
