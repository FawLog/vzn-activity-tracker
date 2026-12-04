import type { OcrPreview } from "./api";

export type AvatarRegion = {source:string;x:number;y:number;size:number};
export type ScoreRegion = {source:string;x:number;y:number;width:number;height:number};
export type ParsedRow = { registrationAnchor?:number; bearDamageAnchor?:number; scoreRegion?:ScoreRegion; avatarRegion?:AvatarRegion; nickname: string; damage?: number; completed?: number; total?: number; points?: number; role?: "main"|"substitute"; rank?: number; unreadableName?: boolean; source: string };
type Word = { text: string; x: number; y: number; right: number; height: number };
type Line = { words: Word[]; y: number; height: number };
export const normalizeName = (name:string) => name.normalize("NFC").trim().replace(/^\s*\[[^\]]+\]\s*/, "").replace(/\s+/g," ").toLowerCase();
const lineText = (line:Line) => line.words.map(w=>w.text).join(" ");
function linesFrom(preview:OcrPreview):Line[] {
  const words:Word[] = preview.tokens.flatMap(t=>{
    if(t.vertices.length!==4 || !t.text.trim())return [];
    const xs=t.vertices.map(v=>v.x),ys=t.vertices.map(v=>v.y);
    return [{text:t.text,x:Math.min(...xs),right:Math.max(...xs),y:(Math.min(...ys)+Math.max(...ys))/2,height:Math.max(1,Math.max(...ys)-Math.min(...ys))}];
  }).sort((a,b)=>a.y-b.y);
  const lines:Line[]=[];
  for(const w of words){
    const line=lines.find(l=>Math.abs(l.y-w.y)<=Math.max(3,Math.min(l.height,w.height)*.55));
    if(line){line.words.push(w);line.height=Math.max(line.height,w.height)}else lines.push({words:[w],y:w.y,height:w.height});
  }
  for(const l of lines)l.words.sort((a,b)=>a.x-b.x);
  return lines.sort((a,b)=>a.y-b.y);
}
function numberFrom(text:string):number|undefined {
  const cleaned=text.trim().replace(/[\s\u00a0\u202f]/g,"");
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(cleaned))return;
  const n=Number(cleaned.replaceAll(",",""));
  return Number.isSafeInteger(n)&&n>=0?n:undefined;
}
export type CanyonTeam={rank:number;state:string;legion:number;tag:string;name:string;score:number};
export type CanyonStat={label:string;value:string;mvp?:string;mvp_value?:string};
export type CanyonSummary={rank:number;legion:number;reported_at?:string;teams:CanyonTeam[];stats:CanyonStat[]};
export type FoundryStat={label:string;value:string;mvp?:string;mvp_value?:number};
export type FoundryReport={legion?:number;own_tag?:string;own_name?:string;own_state?:string;reported_at?:string;ranking_size?:number;stats:FoundryStat[]};
export type FoundryImportInfo = {foundry_report?:FoundryReport;canyon_summary?:CanyonSummary;main_count?:number;substitute_count?:number;outcome?:"victory"|"defeat";own_score?:number;opponent_score?:number;opponent_state?:string;opponent_tag?:string;opponent_name?:string};
type ParsedScreenshot = {rows:ParsedRow[];warnings:string[];foundry?:FoundryImportInfo;rankingEnd?:number};
function numericRuns(line:Line):Array<Word & {value:number}> {
  const groups:Word[]=[];
  for(const w of line.words){
    if(!/^[\d, \u00a0\u202f]+$/u.test(w.text))continue;
    const prev=groups[groups.length-1];
    if(prev&&w.x-prev.right<=Math.max(prev.height,w.height)*.55&&w.x>=prev.x){
      prev.text+=w.text;prev.right=w.right;
    }else groups.push({...w});
  }
  return groups.flatMap(w=>{const value=numberFrom(w.text);return value===undefined?[]:[{...w,value}]});
}
// The in-game combatant dialog repeats the legion and count headers on every
// page. Its per-row Join/Substitute label is the role anchor, not R1–R5
// (those are group headings). Never interpret voting or troop power as points.
const registrationMode=(mode:string)=>mode==="foundry_registration"||mode==="canyon_registration";
const powerHeading=(line:Line,mode:string)=>/\bTroop\s+Power\b/iu.test(lineText(line))||mode==="canyon_registration"&&/^Power$/iu.test(line.words[0]?.text??"");
function foundryCombatantList(lines:Line[],heading:Line,mode:string,sessionKey:string,source:string):ParsedScreenshot {
  const rows:ParsedRow[]=[],warnings:string[]=[],foundry:FoundryImportInfo={};
  if(!registrationMode(mode))return {rows,warnings:["In-game combatant list is registration evidence, not battle results."]};
  const legion=lineText(heading).match(/\bLegion\s*([12])\s+Combatants\b/iu)?.[1];
  if(!legion||sessionKey!=="legion_"+legion)return {rows,warnings:["Combatant list belongs to a different legion. Remove this screenshot."]};
  const troop=lines.find(l=>l.y>heading.y&&powerHeading(l,mode));
  const footer=lines.find(l=>l.y>(troop?.y??heading.y)&&/\bParticipants\s+only\b/iu.test(lineText(l)));
  if(!troop||!footer)return {rows,warnings:["Incomplete combatant dialog header/footer; use an uncropped screenshot."]};
  const headerWords=lines.filter(l=>l.y>heading.y&&l.y<troop.y).flatMap(l=>l.words);
  const join=headerWords.find(w=>/^Join$/iu.test(w.text));
  const sub=headerWords.find(w=>/^Substitute$/iu.test(w.text));
  if(!join||!sub||join.x>=sub.x)return {rows,warnings:["Cannot locate both combatant count columns. Review this screenshot."]};
  const middle=(join.x+sub.x)/2;
  const maxX=Math.max(sub.right,...lines.filter(l=>l.y>=heading.y&&l.y<=footer.y).flatMap(l=>l.words.map(w=>w.right)));
  const readCount=(right:boolean,capacity:number,label:Word)=>{
    const matches=lines.filter(l=>l.y>=label.y-label.height*.6&&l.y<troop.y).flatMap(l=>{
      const words=l.words.filter(w=>(w.x>=middle)===right);
      const text=words.map(w=>w.text).join("").replace(/\s/g,"");
      return [...text.matchAll(/(\d{1,2})\/(\d{1,2})(?!\d)/g)].filter(m=>Number(m[2])===capacity&&Number(m[1])<=capacity).map(m=>Number(m[1]));
    });
    const unique=[...new Set(matches)];
    return unique.length===1?unique[0]:undefined;
  };
  foundry.main_count=readCount(false,30,join);
  foundry.substitute_count=readCount(true,10,sub);
  if(foundry.main_count===undefined||foundry.substitute_count===undefined)
    warnings.push("Unreadable Join/Substitute counts; verify against the in-game header.");
  const area=lines.filter(l=>l.y>troop.y+troop.height*.6&&l.y<footer.y-footer.height*.6);
  const anchors=area.flatMap(l=>l.words).filter(w=>/^(Join|Substitute)$/iu.test(w.text)&&w.x>maxX*.62).sort((a,b)=>a.y-b.y);
  for(let i=0;i<anchors.length;i++){
    const anchor=anchors[i],prev=anchors[i-1],next=anchors[i+1];
    const top=Math.max(troop.y+troop.height*.6,prev?(prev.y+anchor.y)/2:-Infinity,anchor.y-anchor.height*3.2);
    const bottom=Math.min(footer.y-footer.height*.6,next?(anchor.y+next.y)/2:Infinity,anchor.y+anchor.height*3.2);
    const region=area.filter(l=>l.y>top&&l.y<bottom);
    const powers=region.flatMap(numericRuns).filter(w=>w.x>maxX*.19&&w.x<maxX*.51&&w.right<anchor.x&&w.y>=anchor.y-anchor.height*.65&&w.y-anchor.y<=Math.max(w.height,anchor.height)*2.8);
    // Troop power is optional registration evidence, not an eligibility gate.
    // Use its baseline when reliable; otherwise use the role label and the
    // fixed nickname column. Stay inside this card's midpoint boundaries.
    const power=powers.length===1?powers[0]:undefined;
    const nameLeft=power?Math.max(maxX*.20,power.x-power.height*2.35):maxX*.20;
    const nameRight=power?power.x+power.height*2.35:maxX*.40;
    const names=region.filter(l=>power
      ?l.y<power.y-power.height*.55&&power.y-l.y<=Math.max(l.height,power.height)*3.2
      :l.y>=anchor.y-Math.max(l.height,anchor.height)*2.1&&l.y<=anchor.y+anchor.height*.35
    ).map(l=>{
      const words=l.words.filter(w=>w.x>=nameLeft&&w.right<Math.min(anchor.x-anchor.height*.5,maxX*.78));
      const first=words[0],name=words.map(w=>w.text).join(" ").trim();
      return {first,name,l};
    }).filter(v=>v.first&&v.first.x<=nameRight&&/[\p{L}\p{N}]/u.test(v.name)&&numberFrom(v.name)===undefined&&!/^(?:R[0-5]\b|Rank\s+[0-5]\b|Voted\b|Troop\s+Power\b|Participants\s+only\b)/iu.test(v.name)&&!(/^[\d\s,./]+$/u.test(v.name)));
    const distinct=[...new Set(names.map(v=>v.name))];
    if(distinct.length!==1){warnings.push("Skipped incomplete combatant row near y="+Math.round(anchor.y)+": missing or ambiguous nickname.");continue}
    rows.push({nickname:distinct[0],role:/^Join$/iu.test(anchor.text)?"main":"substitute",source});
  }
  if(!anchors.length)warnings.push("No per-player Join/Substitute labels recognized.");
  warnings.push("In-game combatant list: "+rows.length+" of "+anchors.length+" role anchors read. Verify the final roster and both role counts.");
  return {rows,warnings,foundry};
}

function foundryScreenshot(lines:Line[],mode:string,sessionKey:string,source:string):ParsedScreenshot {
  const combatantHeading=lines.find(l=>/\bLegion\s*[12]\s+Combatants\b/iu.test(lineText(l)));
  if(combatantHeading)return foundryCombatantList(lines,combatantHeading,mode,sessionKey,source);
  // A damaged dialog heading should not fall through to the mail parser.
  if(lines.some(l=>/\bParticipants\s+only\b/iu.test(lineText(l)))&&lines.some(l=>powerHeading(l,mode)))
    return {rows:[],warnings:["Cannot verify the in-game combatant list legion. Use a screenshot with the full heading."]};
  const rows:ParsedRow[]=[],warnings:string[]=[],foundry:FoundryImportInfo={};
  const all=lines.flatMap(l=>l.words);
  const maxX=Math.max(1,...all.map(w=>w.right));
  const mailText=lines.map(lineText).join(" ");
  if(registrationMode(mode)&&((mode==="foundry_registration"&&/\bCanyon\s+Clash\b/iu.test(mailText))||(mode==="canyon_registration"&&/\bFoundry\s+Battle\b/iu.test(mailText))))return {rows,warnings:["Mail belongs to a different event. Remove this screenshot."]};
  const legion=mailText.match(/\bLegion\s*([12])\b/iu)?.[1];
  if(legion&&sessionKey!=="legion_"+legion)return {rows,warnings:["Mail belongs to a different legion. Remove this screenshot."]};
  const personal=lines.find(l=>mode==="canyon_results"?/Personal\s+Point\s+Ranking/iu.test(lineText(l)):/Personal\s+Arsenal\s+Points/iu.test(lineText(l)));
  const section=/\b(Combatants|Substitutes)\s*:\s*(\d+)\s*\/\s*(\d+)/iu;
  const headers=lines.flatMap(l=>{const m=lineText(l).match(section);if(!m)return [];const role=m[1].toLowerCase()==="combatants"?"main" as const:"substitute" as const;const n=Number(m[2]);if(n<0||n>(role==="main"?30:10))return [];if(role==="main")foundry.main_count=n;else foundry.substitute_count=n;return [{y:l.y,role}];});
  if(registrationMode(mode)){
    if(personal||/\b(?:Legion Tally|Personal Arsenal Points|Personal Point Ranking|DEFEAT!|VICTORY!)\b/iu.test(mailText))return {rows,warnings:["Battle result mail is not a registration list."]};
    const ranks=all.filter(w=>/^[RР]\s*[0-5]$/iu.test(w.text)&&w.x<maxX*.5).sort((a,b)=>a.y-b.y);
    for(let i=0;i<ranks.length;i++){
      const rank=ranks[i],prev=ranks[i-1],next=ranks[i+1];
      const preceding=headers.filter(h=>h.y<rank.y);
      const header=preceding[preceding.length-1];
      const top=Math.max(header?.y??-Infinity,rank.y-rank.height*4.5,prev?(prev.y+rank.y)/2-rank.height*.5:-Infinity);
      const bottom=Math.min(rank.y+rank.height*.65,next?(rank.y+next.y)/2:Infinity);
      const region=lines.filter(l=>l.y>top&&l.y<=bottom);
      const rightValues=region.flatMap(l=>[...numericRuns(l),...l.words.filter(w=>/^\d+(?:\.\d+)?[KMBT]$/iu.test(w.text))]).filter(w=>w.x>rank.x+rank.height*6);
      const right=rightValues.length===1?rightValues[0].x-rank.height*.35:rank.x+rank.height*14;
      const nameWords=region.flatMap(l=>l.words).filter(w=>w.y<rank.y-rank.height*.4&&w.x>=rank.x-rank.height&&w.right<right&&!/^[RР]\s*[0-5]$/iu.test(w.text));
      const base=nameWords.filter(w=>/[\p{L}\p{N}]/u.test(w.text)).sort((a,b)=>b.height-a.height||a.y-b.y)[0];
      const nickname=base?nameWords.filter(w=>Math.abs(w.y-base.y)<=Math.max(w.height,base.height)*.95).sort((a,b)=>a.x-b.x).map(w=>w.text).join(" ").trim():"";
      if(!nickname||rightValues.length!==1){warnings.push("Incomplete or ambiguous registration row near y="+Math.round(rank.y));continue}
      const role=header?.role??(headers.some(h=>h.role==="substitute"&&h.y>rank.y)?"main":undefined);
      rows.push({nickname,...(role?{role}:{}),source});
    }
    if(!ranks.length)warnings.push("No complete R0–R5 registration rows found.");
    if(rows.some(r=>!r.role))warnings.push("Section header not visible; verify main/substitute role or use overlap matching.");
    return {rows,warnings,foundry};
  }
  return foundryBattleReport(lines,sessionKey,source);
}

// A report banner, tally and personal ranking are separate evidence lanes.
// Rewards are never candidates for team scores.
function foundryBattleReport(lines:Line[],sessionKey:string,source:string):ParsedScreenshot {
  const text=lines.map(lineText).join(" ");
  const empty=(warning:string):ParsedScreenshot=>({rows:[],warnings:[warning]});
  if(/Canyon\s+Clash|Personal\s+Point\s+Ranking|Combatants\s*:|Substitutes\s*:|selected as a combatant/iu.test(text))return empty("Mail belongs to a different event or registration stage.");
  const legion=text.match(/\bLegion\s*([12])\b/iu)?.[1];
  if(legion&&sessionKey!=="legion_"+legion)return empty("Mail belongs to a different legion.");
  const foundry:FoundryImportInfo={},warnings:string[]=[],report:FoundryReport={stats:[]};
  const maxX=Math.max(1,...lines.flatMap(l=>l.words.map(w=>w.right)));
  const heading=lines.find(l=>/Personal\s+Arsenal\s+Points/iu.test(lineText(l)));
  const outcomeLine=lines.find(l=>/^\s*(VICTORY|DEFEAT)\s*!?\s*$/iu.test(lineText(l)));
  if(outcomeLine){
    const footer=lines.find(l=>l.y>outcomeLine.y&&/^(?:Rewards|Legion Tally|Personal Arsenal Points)\b/iu.test(lineText(l)));
    const banner=lines.filter(l=>l.y>outcomeLine.y&&l.y<(footer?.y??outcomeLine.y+outcomeLine.height*10));
    const readSide=(right:boolean)=>{
      const ls=banner.map(l=>({...l,words:l.words.filter(w=>(w.x>=maxX*.5)===right)})).filter(l=>l.words.length);
      const team=ls.find(l=>/\[[^\]]+\]\s*\S/u.test(lineText(l)));
      const m=team&&lineText(team).match(/\[\s*([^\]]+?)\s*\]\s*(.+)$/u);
      const state=ls.map(lineText).join(" ").match(/#\s*(\d{1,6})\b/u)?.[1];
      const scores=team?ls.filter(l=>l.y>team.y).flatMap(numericRuns):[];
      return {tag:m?.[1].replace(/\s+/gu,""),name:m?.[2].trim(),state,score:scores.length===1?scores[0].value:undefined};
    };
    const own=readSide(false),opp=readSide(true),outcome=/VICTORY/iu.test(lineText(outcomeLine))?"victory":"defeat";
    if(!legion||!own.tag||!own.name||!own.state||!opp.tag||!opp.name||!opp.state||own.score===undefined||opp.score===undefined||(outcome==="victory"?own.score<=opp.score:own.score>=opp.score))
      return empty("Incomplete or contradictory Foundry battle banner. Replace with a readable full report.");
    Object.assign(foundry,{outcome,own_score:own.score,opponent_score:opp.score,opponent_tag:opp.tag,opponent_name:opp.name,opponent_state:opp.state});
    Object.assign(report,{legion:Number(legion),own_tag:own.tag,own_name:own.name,own_state:own.state});
    const timestamp=lines.filter(l=>l.y<outcomeLine.y).map(lineText).join(" ").match(/\b(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})\b/u);
    if(timestamp)report.reported_at=timestamp[1]+"T"+timestamp[2];
    else warnings.push("Report timestamp unreadable; verify date against the mail.");
  }
  const tally=lines.filter(l=>l.y<(heading?.y??Infinity));
  const labels=["Imperial Foundry Control Duration","Control Rewards","Gathering Rewards","Loot Rewards","KO Rewards","Sieges by Mercenaries"];
  const anchors=tally.flatMap(l=>{const label=labels.find(s=>lineText(l).toLowerCase().includes(s.toLowerCase()));return label?[{l,label}]:[]});
  for(let i=0;i<anchors.length;i++){
    const {l,label}=anchors[i];
    const end=anchors[i+1]?.l.y??heading?.y??Infinity;
    const region=tally.filter(v=>v.y>=l.y&&v.y<end&&v.y<=l.y+l.height*12);
    const mvpLine=region.find(v=>/\bMVP\b/u.test(lineText(v)));
    const totals=region.filter(v=>!mvpLine||v.y<mvpLine.y);
    const duration=label===labels[0]?totals.map(lineText).join(" ").match(/\b\d{1,3}\s*:\s*\d{2}\s*:\s*\d{2}\b/u)?.[0].replace(/\s+/gu,""):undefined;
    const nums=totals.flatMap(v=>numericRuns(v).filter(n=>n.x>=maxX*.24&&v.y>=l.y));
    const value=label===labels[0]?duration:nums.length===1?String(nums[0].value):undefined;
    if(value===undefined){warnings.push(label+": total unreadable on this screenshot.");continue}
    const stat:FoundryStat={label,value};
    if(mvpLine){
      // MVP sits beside the avatar, not necessarily on the name baseline.
      // Bound the name search by the actual MVP score and the category total;
      // never borrow a name from a neighboring tally category.
      const mvpRegion=region.filter(v=>v.y>=mvpLine.y-mvpLine.height*2.5&&v.y<end&&v.y<=mvpLine.y+mvpLine.height*3.5);
      const mvpNumbers=mvpRegion.flatMap(v=>numericRuns(v).filter(n=>n.x>=maxX*.35&&v.y>=mvpLine.y-mvpLine.height*.55));
      if(mvpNumbers.length===1){
        const score=mvpNumbers[0];
        stat.mvp_value=score.value;
        const marker=mvpLine.words.find(w=>/\bMVP\b/u.test(w.text));
        const nameLeft=Math.max(maxX*.35,score.x-score.height*2.7,(marker?.right??0)+score.height*.5);
        const totalBottom=Math.max(l.y,...nums.map(n=>n.y+n.height*.5));
        const names=mvpRegion.filter(v=>v.y>totalBottom&&v.y>=score.y-score.height*4.5&&v.y<=score.y-score.height*.45).map(v=>v.words.filter(w=>w.x>=nameLeft&&w.right>score.x-score.height*.8&&!/\bMVP\b/u.test(w.text)).map(w=>w.text).join(" ").trim()).filter(n=>/[\p{L}\p{N}]/u.test(n)&&numberFrom(n)===undefined&&!/^(?:Mail|Delete)$/iu.test(n));
        if(names.length===1)stat.mvp=names[0];
        else warnings.push(label+": MVP nickname unreadable; score retained without identity.");
      }else warnings.push(label+": MVP score unreadable.");
    }
    report.stats.push(stat);
  }
  if(report.legion||report.stats.length)foundry.foundry_report=report;
  const isTally=anchors.length>0||/Legion Tally|\bMVP\b/iu.test(text);
  if(!heading&&(outcomeLine||isTally))return {rows:[],warnings:[...warnings,...(!report.legion&&!report.stats.length?["No readable Foundry report evidence."]:[])],foundry};
  const ranking=personalRanking(lines,sessionKey,source,/Personal\s+Arsenal\s+Points/iu);
  const last=ranking.rows.at(-1);
  const rankingEnd=/Expires\s+at/iu.test(text)&&last?.rank!==undefined&&last.points!==undefined?last.rank:undefined;
  return {rows:ranking.rows,warnings:[...warnings,...ranking.warnings],foundry,...(rankingEnd!==undefined?{rankingEnd}:{})};
}
// Canyon mail has a left rank column and a two-line name/score column.
 // Preserve numeric evidence even when a decorative or invisible name defeats OCR.
function personalRanking(lines:Line[],sessionKey:string,source:string,headingPattern=/Personal\s+Point\s+Ranking/iu):ParsedScreenshot {
  const mailText=lines.map(lineText).join(" ");
  const empty=(warning:string):ParsedScreenshot=>({rows:[],warnings:[warning]});
  const legion=mailText.match(/\bLegion\s*([12])\b/iu)?.[1];
  if(legion&&sessionKey!=="legion_"+legion)return empty("Mail belongs to a different legion.");
  if(/Combatants\s*:|Substitutes\s*:|Participants\s+only|selected as a combatant/iu.test(mailText))return empty("Registration is not a personal ranking.");
  const heading=lines.find(l=>headingPattern.test(lineText(l)));
  const footer=lines.find(l=>/Expires\s+at|^\s*Delete\s*$/iu.test(lineText(l))&&l.y>(heading?.y??0));
  const area=lines.filter(l=>l.y>(heading?.y??-Infinity)&&l.y<(footer?.y??Infinity)&&!/^\s*(Mail|Delete)\s*$/iu.test(lineText(l)));
  const all=area.flatMap(l=>l.words);
  const maxX=Math.max(1,...lines.flatMap(l=>l.words.map(w=>w.right)));
  const rankCandidates=all.filter(w=>w.x<maxX*.24&&/^\d{1,2}$/u.test(w.text)&&Number(w.text)>=1&&Number(w.text)<=40);
  // A standalone numeric score in the name column. The position is calibrated
  // from the repeated scores, rather than from nickname width or font size.
  const numbers=area.flatMap(l=>numericRuns(l).filter(w=>w.x>=maxX*.26).map(w=>({...w,line:l})));
  const plausible=numbers.filter(n=>!n.line.words.some(w=>w.x>=n.x-n.height*.5&&w.right>n.right+n.height*.4&&/[\p{L}]/u.test(w.text)));
  const seeds=plausible.filter(n=>n.value>=100||n.text.includes(","));
  const pool=seeds.length?seeds:plausible;
  const aligned=pool.map(n=>({n,count:pool.filter(m=>Math.abs(m.x-n.x)<=Math.max(n.height,m.height)*1.5).length})).sort((a,b)=>b.count-a.count||a.n.x-b.n.x)[0]?.n;
  const scores=aligned?plausible.filter(n=>Math.abs(n.x-aligned.x)<=Math.max(n.height,aligned.height)*1.8):[];
  // Calibrate the narrow rank lane from recurring, increasing anchors.
  // A digit in an avatar frame or a partially visible medal is not a rank.
  const center=(w:Word)=>(w.x+w.right)/2;
  const candidates=rankCandidates.filter(w=>!aligned||w.right<aligned.x-Math.max(w.height,aligned.height)*3);
  if(candidates.length>120)return empty("Too many ambiguous rank anchors; use a clear ranking screenshot.");
  const chains=candidates.map(seed=>{
    const lane=candidates.filter(w=>Math.abs(center(w)-center(seed))<=Math.max(w.height,seed.height)*1.15).sort((a,b)=>a.y-b.y);
    const paths:Word[][]=lane.map(w=>[w]);
    for(let i=0;i<lane.length;i++)for(let j=0;j<i;j++){
      const a=lane[j],b=lane[i];
      if(Number(a.text)>=Number(b.text)||b.y-a.y<=Math.max(a.height,b.height)*2.1)continue;
      if(paths[j].length+1>paths[i].length)paths[i]=[...paths[j],b];
    }
    return paths.sort((a,b)=>b.length-a.length||a[0].x-b[0].x)[0]??[];
  });
  const chain=chains.sort((a,b)=>b.length-a.length||a[0].x-b[0].x)[0]??[];
  const rankWords=chain.filter((w,i)=>{
    if(chain.length<4||i>0&&i<chain.length-1)return true;
    const inner=chain.slice(1,-1);
    const pitches=inner.slice(1).map((v,j)=>(v.y-inner[j].y)/(Number(v.text)-Number(inner[j].text))).sort((a,b)=>a-b);
    const pitch=pitches[Math.floor(pitches.length/2)];
    const neighbour=i===0?chain[1]:chain[i-1];
    const delta=Math.abs(Number(neighbour.text)-Number(w.text));
    const distance=Math.abs(neighbour.y-w.y);
    return !pitch||delta===1||distance>=pitch*delta*.62;
  });
  if(!heading&&!rankWords.length)return empty("Personal ranking header or rank anchors missing.");
  // A rank is vertically between the nickname and the score. Restrict its
  // score search to the same physical row, allowing real baseline offsets.
  const claimed=new Set<number>();
  const entries:{rank?:number;score?:typeof scores[number];y:number;height:number}[]=[];
  const orderedRanks=rankWords.sort((a,b)=>a.y-b.y);
  const pitches=orderedRanks.slice(1).map((w,i)=>(w.y-orderedRanks[i].y)/(Number(w.text)-Number(orderedRanks[i].text))).filter(v=>v>0).sort((a,b)=>a-b);
  const pitch=pitches[Math.floor(pitches.length/2)];
  for(let j=0;j<orderedRanks.length;j++){
    const w=orderedRanks[j],prev=orderedRanks[j-1],next=orderedRanks[j+1];
    const eligible=scores.map((n,i)=>({n,i})).filter(({n,i})=>{
      const h=Math.max(n.height,w.height),dy=n.y-w.y;
      return !claimed.has(i)&&n.x>w.right+w.height*2&&dy>=-h*.8&&dy<=Math.max(h*3.2,Math.min(pitch??h*8,h*8)*.49)
        &&(!prev||n.y>(prev.y+w.y)/2)&&(!next||n.y<(w.y+next.y)/2);
    }).sort((a,b)=>Math.abs(a.n.y-w.y-w.height)-Math.abs(b.n.y-w.y-w.height));
    const hit=eligible[0];
    if(hit)claimed.add(hit.i);
    entries.push({rank:Number(w.text),score:hit?.n,y:hit?.n.y??w.y+w.height,height:hit?.n.height??w.height});
  }
  // Podium medals may not be recognized as text. Only infer ranks 1–3 if
  // the titled page and the fourth rank establish an unambiguous prefix.
  const fourth=entries.find(e=>e.rank===4);
  const unclaimed=scores.filter((_,i)=>!claimed.has(i));
  const podium=heading&&fourth?unclaimed.filter(n=>n.y<fourth.y-fourth.height*2):[];
  const knownPodium=entries.filter(e=>(e.rank??40)<=3);
  const missingPodium=[1,2,3].filter(rank=>!knownPodium.some(e=>e.rank===rank));
  if(fourth&&podium.length===missingPodium.length&&podium.length){
    const combined=[...knownPodium,...podium.map(n=>({score:n,y:n.y,height:n.height}))].sort((a,b)=>a.y-b.y);
    if(combined.length===3&&combined.every((e,i)=>!("rank" in e)||e.rank===i+1)){
      combined.forEach((e,i)=>{if(!("rank" in e))entries.push({...e,rank:i+1})});
    }
  }
  // Keep visible complete score/name rows if a rank numeral was lost.
  // A clipped score at the top without its rank or nickname is ignored.
  for(const n of unclaimed){
    if(entries.some(e=>e.score===n))continue;
    entries.push({score:n,y:n.y,height:n.height});
  }
  entries.sort((a,b)=>a.y-b.y);
  const rows:ParsedRow[]=[],warnings:string[]=[];
  for(let i=0;i<entries.length;i++){
    const e=entries[i],prev=entries[i-1],n=e.score,h=e.height;
    const x=n?.x??aligned?.x;
    const top=Math.max(e.y-Math.max(h*4.5,Math.min(pitch??h*7,h*8)*.72),prev?prev.y+Math.max(prev.height,h)*.6:-Infinity);
    const candidates=x===undefined?[]:area.filter(l=>l.y>=top&&l.y<e.y-h*.55).map(l=>{
      // Decorations may start before the score column. Allow the whole name
      // lane but never pull text from the avatar or rank lane.
      const words=l.words.filter(w=>w.x>=x-h*2.7&&w.right>x-h*.8);
      return {l,words,name:words.map(w=>w.text).join(" ").trim()};
    }).filter(v=>v.words.length&&/[\p{L}\p{N}]/u.test(v.name)&&numberFrom(v.name)===undefined&&!/Personal\s+(?:Point\s+Ranking|Arsenal\s+Points)|Expires\s+at|^\s*(Mail|Delete)\s*$/iu.test(v.name));
    const best=candidates.at(-1);
    // Include detached superscripts/decorative glyphs on the same baseline.
    const name=best&&x!==undefined?candidates.filter(v=>Math.abs(v.l.y-best.l.y)<=Math.max(v.l.height,best.l.height)*.85).flatMap(v=>v.words).sort((a,b)=>a.x-b.x).map(w=>w.text).join(" ").trim():"";
    if(!name&&e.rank===undefined)continue;
    if(!name)warnings.push("Rank "+e.rank+": nickname unreadable; select the player manually.");
    if(!n)warnings.push("Rank "+e.rank+": points unreadable; enter the visible score manually.");
    const anchor=e.rank===undefined?undefined:rankWords.find(w=>Number(w.text)===e.rank);
    const rankCenter=rankWords.length?rankWords.map(center).sort((a,b)=>a-b)[Math.floor(rankWords.length/2)]:undefined;
    const cropX=x!==undefined&&rankCenter!==undefined?rankCenter+(x-rankCenter)*.56:undefined;
    const cropSize=x!==undefined&&rankCenter!==undefined?(x-rankCenter)*.36:0;
    const cropY=anchor?.y??(n?n.y-h*1.1:undefined);
    const avatarRegion=e.rank!==undefined&&cropX!==undefined&&cropY!==undefined&&cropSize>=20?{source,x:cropX-cropSize/2,y:cropY-cropSize/2,size:cropSize}:undefined;
    // A missing number is not zero. Estimate a narrow crop using actual score
    // baselines of the other anchored rows, only if they agree geometrically.
    const observations=entries.flatMap(other=>{const a=rankWords.find(w=>Number(w.text)===other.rank);return a&&other.score?[{dy:other.score.y-a.y,h:other.score.height,x:other.score.x,right:other.score.right}]:[]});
    const median=(values:number[])=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
    let scoreRegion:ScoreRegion|undefined;
    if(!n&&anchor&&observations.length>=2){
      const dy=median(observations.map(v=>v.dy)),sh=median(observations.map(v=>v.h)),sx=median(observations.map(v=>v.x));
      const consistent=observations.filter(v=>Math.abs(v.dy-dy)<=sh*.7&&Math.abs(v.x-sx)<=sh);
      if(consistent.length>=2&&consistent.length>=observations.length*.7&&dy>0){
        const left=Math.max(0,sx-sh*.35),top=anchor.y+dy-sh*.85;
        const right=Math.min(maxX,Math.max(sx+sh*8,...consistent.map(v=>v.right+sh*.4)));
        const bottom=top+sh*1.7;
        const otherAnchor=rankWords.find(w=>w.y>anchor.y);
        if(right>left&&top>anchor.y&&(!otherAnchor||bottom<(anchor.y+otherAnchor.y)/2)&&(!footer||bottom<footer.y))scoreRegion={source,x:left,y:top,width:right-left,height:bottom-top};
      }
    }
    rows.push({nickname:name||("Unreadable nickname · rank "+e.rank),...(!name?{unreadableName:true}:{}),...(e.rank!==undefined?{rank:e.rank}:{}),...(n?{points:n.value}:{}),...(avatarRegion?{avatarRegion}:{}),...(scoreRegion?{scoreRegion}:{}),source});
  }
  warnings.push("Personal results: "+rows.length+" rows including "+rows.filter(r=>r.points===0).length+" explicit zeros. Review all matches.");
  return {rows,warnings};
}

const canyonStatLabels=["Total Fuel Used","Enemy Squads Defeated","Occupied Buildings","Total Battle Speedups Used","Total March Accelerator I Used","Total March Accelerator II Used","Total Retreats","Total Advances"];
function canyonScreenshot(lines:Line[],sessionKey:string,source:string):ParsedScreenshot {
  const mailText=lines.map(lineText).join(" ");
  const empty=(warning:string):ParsedScreenshot=>({rows:[],warnings:[warning]});
  if(/\bFoundry\s+Battle\b|Personal\s+Arsenal\s+Points|Legion\s+Tally/iu.test(mailText))return empty("Mail belongs to a different event.");
  const heading=mailText.match(/\[?\s*Legion\s*([12])\s*\]?\s+of\s+your\s+alliance\s+ranked\s+No\s*\.?\s*([123])\b/iu);
  if(!heading){
    if(/ranked\s+No|Total Fuel Used|Enemy Squads Defeated|Occupied Buildings/iu.test(mailText))return empty("Incomplete Canyon summary header; use the complete report.");
    return personalRanking(lines,sessionKey,source);
  }
  if(sessionKey!=="legion_"+heading[1])return empty("Canyon report belongs to a different legion.");
  if(!/Canyon\s+Clash/iu.test(mailText))return empty("Cannot verify Canyon report title.");
  const header=lines.find(l=>/\bStats\b/iu.test(lineText(l))&&/\bMVP\b/iu.test(lineText(l)));
  const states=lines.flatMap(l=>l.words.map((w,i)=>({w,state:(w.text+" "+(l.words[i+1]?.text??"")).match(/^#\s*(\d{3,6})\b/u)?.[1]}))).filter(v=>v.state);
  if(!header||states.length!==3)return empty("Cannot locate all three Canyon team columns; review report manually.");
  const ordered=states.sort((a,b)=>a.w.x-b.w.x);
  const xCenters=ordered.map(s=>(s.w.x+s.w.right)/2);
  const columns:{state:string;legion:number;lines:Line[];teamLine:Line; scores:{value:number;y:number;height:number}[]}[]=[];
  const teams:CanyonTeam[]=[];
  for(let i=0;i<3;i++){
    const anchor=ordered[i],left=i===0?-Infinity:(xCenters[i-1]+xCenters[i])/2,right=i===2?Infinity:(xCenters[i]+xCenters[i+1])/2;
    const column=lines.filter(l=>l.y>anchor.w.y+anchor.w.height*.35&&l.y<header.y-header.height*.4).map(l=>({...l,words:l.words.filter(w=>(w.x+w.right)/2>=left&&(w.x+w.right)/2<right)})).filter(l=>l.words.length);
    const legionLine=column.find(l=>/Legion\s*[12]/iu.test(lineText(l)));
    const teamLine=column.find(l=>/\[\s*[^\]]+\s*\]/u.test(lineText(l)));
    if(!legionLine||!teamLine)return empty("Incomplete team identity in Canyon report.");
    const legion=Number(lineText(legionLine).match(/Legion\s*([12])/iu)?.[1]);
    const scores=column.filter(l=>l.y>teamLine.y).flatMap(l=>{
      // Vision may split commas, place a numeric glyph from the score icon
      // beside the number, or split the number into several word boxes.
      const text=lineText(l);
      const full=[...text.matchAll(/(?:^|[^\d,])(\d{1,3}(?:\s*,\s*\d{3})+)(?![\d,])/gu)].map(m=>numberFrom(m[1])).filter((n):n is number=>n!==undefined);
      if(full.length===1)return [{value:full[0],y:l.y,height:l.height}];
      if(full.length>1)return [];
      const plain=numericRuns(l).filter(n=>n.value>=1000);
      if(plain.length===1)return [{value:plain[0].value,y:l.y,height:l.height}];
      // Retain small/zero scores when the line contains just a number.
      const small=numberFrom(text);
      return small!==undefined?[{value:small,y:l.y,height:l.height}]:[];
    });
    columns.push({state:anchor.state!,legion,lines:column,teamLine,scores});
  }
  const aligned=columns[0].scores.flatMap(a=>columns[1].scores.flatMap(b=>columns[2].scores.flatMap(c=>{
    const group=[a,b,c],h=Math.max(...group.map(s=>s.height));
    return Math.max(...group.map(s=>s.y))-Math.min(...group.map(s=>s.y))<=h*1.6?[group]:[];
  }))).sort((a,b)=>Math.min(...b.map(s=>s.y))-Math.min(...a.map(s=>s.y)));
  if(!aligned.length)return empty("Unreadable or ambiguous Canyon team score.");
  const scoreRow=aligned[0];
  if(aligned.length>1&&Math.abs(aligned[1][0].y-scoreRow[0].y)<=scoreRow[0].height)return empty("Ambiguous Canyon team score row.");
  for(let i=0;i<3;i++){
    const {state,legion,lines,teamLine}=columns[i],score=scoreRow[i];
    const tagName=lines.filter(l=>l.y>=teamLine.y&&l.y<score.y).map(lineText).join(" ").match(/^\[\s*([^\]]+?)\s*\]\s*(.+)$/u);
    if(!tagName||!legion)return empty("Incomplete Canyon alliance name.");
    teams.push({rank:0,state,legion,tag:tagName[1].replace(/\s+/gu,""),name:tagName[2].trim(),score:score.value});
  }
  teams.sort((a,b)=>b.score-a.score);
  if(new Set(teams.map(t=>t.score)).size!==3)return empty("Tied Canyon team scores require manual review of ranking.");
  teams.forEach((t,i)=>t.rank=i+1);
  const rank=Number(heading[2]),legion=Number(heading[1]);
  if(teams[rank-1].legion!==legion)return empty("Canyon team ranking conflicts with report legion.");
  const stats:CanyonStat[]=[];
  const mvpWord=header.words.find(w=>/MVP/iu.test(w.text));
  const statsWord=header.words.find(w=>/Stats/iu.test(w.text));
  const split=mvpWord&&statsWord?Math.max((mvpWord.x+statsWord.right)/2,(xCenters[1]+xCenters[2])/2-15):Infinity;
  const area=lines.filter(l=>l.y>header.y);
  const anchors=area.map(l=>{
    const text=l.words.filter(w=>w.x<split).map(w=>w.text).join(" ");
    const m=text.match(/^(.+?)\s*:\s*([\d,.]+\s*[KMBT]?)\s*$/iu);
    const label=m&&canyonStatLabels.find(k=>k.toLowerCase()===m[1].trim().toLowerCase());
    return label&&m?{l,label,value:m[2].replace(/\s+/gu,"")}:null;
  }).filter((v):v is {l:Line;label:string;value:string}=>v!==null);
  for(let i=0;i<anchors.length;i++){
    const a=anchors[i],prev=anchors[i-1],next=anchors[i+1];
    const top=prev?(prev.l.y+a.l.y)/2:header.y,bottom=next?(a.l.y+next.l.y)/2:a.l.y+a.l.height*2;
    const rightText=area.filter(l=>l.y>top&&l.y<bottom).flatMap(l=>l.words.filter(w=>w.x>=split)).map(w=>w.text).join(" ").trim();
    const mvp=rightText.match(/^(.+?)\s*:\s*([\d,.]+\s*[KMBT]?)$/iu);
    stats.push({label:a.label,value:a.value,...(mvp?{mvp:mvp[1].trim(),mvp_value:mvp[2].replace(/\s+/gu,"")}:{})});
  }
  const timestamp=mailText.match(/\b(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})\b/u);
  return {rows:[],warnings:["Canyon team report: verify three teams, placement and recognized statistics. "+stats.length+" statistic rows read."],foundry:{canyon_summary:{rank,legion,teams,stats,...(timestamp?{reported_at:timestamp[1]+"T"+timestamp[2]+"Z"}:{})}}};
}

export function parseScreenshot(preview:OcrPreview,eventType:string,sessionKey:string,source:string):ParsedScreenshot {
  const lines=linesFrom(preview), rows:ParsedRow[]=[],warnings:string[]=[];
  if(!lines.length)return {rows,warnings:["No word coordinates; inspect the original screenshot and raw text."]};
  if(eventType==="canyon_results")return canyonScreenshot(lines,sessionKey,source);
  if(registrationMode(eventType)||eventType==="foundry_results")return foundryScreenshot(lines,eventType,sessionKey,source);
  if(eventType==="bear_trap"){
    const heading=lines.find(l=>/(?:Trap\s*[12]\s*Damage\s*Rewards|(?:ловушк[аеиу]|капкан)\s*[12])/iu.test(lineText(l)));
    const trap=heading&&lineText(heading).match(/(?:Trap|ловушк[аеиу]|капкан)\s*([12])/iu)?.[1];
    if(trap&&sessionKey!=="trap_"+trap){if(sessionKey==="trap_1"||sessionKey==="trap_2")return {rows,warnings:["Trap header does not match the selected session."]};warnings.push("Verify host and local trap number: screenshot numbering may differ from group cycle numbering.");}
    if(!trap)warnings.push("Trap number not visible: verify selected session manually.");
    const header=lines.find(l=>l.y>(heading?.y??-1)&&/(?:Ranking|рейтинг|место)/iu.test(lineText(l))&&/(?:Damage\s*Points|урон)/iu.test(lineText(l)));
    if(!header)warnings.push("Ranking header not visible; verify screenshot type manually.");
    // Damage labels are row anchors. OCR may put avatar/rank decorations on
    // their own intervening lines, so the immediately preceding line is not
    // necessarily the nickname. Search within the same bounded row and column.
    const damagePattern=/(?:Damage\s*Points|(?:очки\s+)?урона?)\s*:\s*(.+)$/iu;
    const anchors=lines.filter(l=>l.y>(header?.y??heading?.y??-1)&&damagePattern.test(lineText(l)));
    let positiveAnchors=0, readableRows=0;
    for(let i=0;i<anchors.length;i++){
      const l=anchors[i],text=lineText(l),match=text.match(damagePattern)!;
      const damage=numberFrom(match[1]);
      const label=l.words.find(w=>/^(?:Damage|очки|урон)/iu.test(w.text));
      if(damage===0){warnings.push("Skipped zero/unranked row: "+text);continue}
      positiveAnchors++;
      if(damage===undefined||!label){warnings.push("Unreadable damage row: "+text);continue}
      const top=Math.max(header?.y??heading?.y??-1,anchors[i-1]?.y??-1,l.y-l.height*5);
      const region=lines.filter(n=>n.y>top&&n.y<l.y);
      const all=region.flatMap(n=>n.words);
      const nearby=all.filter(w=>w.right<label.x-l.height).map(w=>w.text).join(" ");
      if(/un\s*ran\s*ked|unran\s*ked|без\s*ранга/iu.test(nearby)){warnings.push("Skipped zero/unranked row: "+text);continue}
      const column=(w:Word)=>w.x>=label.x-l.height*1.25&&w.right>=label.x-l.height*.5;
      // Reassemble slightly offset tag/name glyphs around each candidate baseline.
      const candidates=region.map(n=>{
        const words=all.filter(w=>column(w)&&Math.abs(w.y-n.y)<=Math.max(w.height,n.height)*.8)
          .sort((a,b)=>a.x-b.x);
        const raw=words.map(w=>w.text).join(" ").trim();
        const tagged=raw.match(/^\s*\[\s*([^\]]{1,24})\]\s*(.+)$/u);
        const name=(tagged?tagged[2]:raw).trim();
        const first=words[0];
        const plausible=!!first&&Math.abs(first.x-label.x)<=l.height*1.25&&
          /\p{L}/u.test(name)&&!/(?:Damage\s*Points|Damage\s*Ranking|Personal\s*Damage|Rewards|Ranking|урон|рейтинг)/iu.test(name);
        return {name,tagged:!!tagged,plausible,y:n.y};
      }).filter(c=>c.plausible);
      const tagged=candidates.filter(c=>c.tagged);
      const distinct=[...new Set(tagged.map(c=>c.name))];
      // Prefer an explicit alliance tag. Without one, only accept an unambiguous
      // aligned text line; never borrow a nickname from the previous damage row.
      const plain=[...new Set(candidates.filter(c=>!c.tagged).map(c=>c.name))];
      const name=distinct.length===1?distinct[0]:distinct.length===0&&plain.length===1?plain[0]:"";
      if(!name){
        warnings.push("Cannot associate damage with a nickname: "+text);
        rows.push({nickname:"Unreadable nickname",unreadableName:true,damage,source,bearDamageAnchor:l.y});
        continue;
      }
      readableRows++;
      rows.push({nickname:name,damage,source});
    }
    warnings.push("Bear damage rows: "+readableRows+" of "+positiveAnchors+" detected non-zero damage anchors; verify against the screenshot.");
  }else if(eventType==="alliance_championship"){
    const header=lines.find(l=>/(?:Registered|зарегистрирован[оы]?|регистрация)\s*:\s*\d+\s*\/\s*\d+/iu.test(lineText(l)));
    if(!header)warnings.push("Registration header not visible; verify screenshot type manually.");
    const all=lines.flatMap(l=>l.words).filter(w=>w.y>(header?.y??-1));
    // The rank labels (R1–R5) anchor cards, not player identity. Accept a split
    // "R" + digit only on the same baseline with a small horizontal gap.
    const isRank=(w:Word)=>/^[RР]\s*[1-5]$/iu.test(w.text);
    const candidates=all.filter(isRank);
    const splitParts=new Set<Word>();
    for(const lead of all.filter(w=>/^[RР]$/iu.test(w.text))){
      const next=all.filter(w=>/^[1-5]$/u.test(w.text)&&w.x>=lead.right-1&&w.x-lead.right<=lead.height*.65&&Math.abs(w.y-lead.y)<=Math.min(w.height,lead.height)*.4)
        .sort((a,b)=>a.x-b.x)[0];
      if(next&&!splitParts.has(next)){
        splitParts.add(lead);splitParts.add(next);
        candidates.push({text:lead.text+next.text,x:lead.x,right:next.right,y:(lead.y+next.y)/2,height:Math.max(lead.height,next.height)});
      }
    }
    const median=(values:number[])=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)]};
    const typicalHeight=median(candidates.map(w=>w.height))??0;
    const lane=candidates.map(a=>candidates.filter(b=>Math.abs(a.x-b.x)<=typicalHeight*.8))
      .sort((a,b)=>b.length-a.length)[0]??[];
    // A repeated left lane distinguishes real rank labels from text in avatars.
    const ranks=(lane.length>=3&&lane.length*2>candidates.length?lane:candidates).sort((a,b)=>a.y-b.y)
      .filter((w,i,sorted)=>i===0||Math.abs(w.y-sorted[i-1].y)>typicalHeight*.55);
    const rankX=median(ranks.map(r=>r.x))??0;
    const rightValue=(w:Word)=>w.x>rankX+typicalHeight*6&&/^\d[\d.,\s]*$/u.test(w.text);
    const pageValueX=median(all.filter(rightValue).map(w=>w.x));
    for(let i=0;i<ranks.length;i++){
      const rank=ranks[i],previous=ranks[i-1],next=ranks[i+1];
      const top=Math.max(header?.y??-1,rank.y-rank.height*4.5,previous?(previous.y+rank.y)/2-rank.height*.5:-Infinity);
      const bottom=Math.min(rank.y+rank.height*.65,next?(rank.y+next.y)/2:Infinity);
      const region=all.filter(w=>w.y>top&&w.y<=bottom);
      const rightWords=region.filter(w=>rightValue(w)&&(pageValueX===undefined||Math.abs(w.x-pageValueX)<=typicalHeight*4));
      const left=rank.x-rank.height*.65;
      const right=Math.min(rightWords.length?Math.min(...rightWords.map(w=>w.x)):Infinity,pageValueX??rank.x+rank.height*18);
      const nameWords=region.filter(w=>w.y<rank.y-rank.height*.4&&w.x>=left&&w.right<right&&!isRank(w)&&!splitParts.has(w));
      // Preserve offset decorations when they share the same nickname baseline.
      const base=nameWords.filter(w=>/\p{L}|\p{N}/u.test(w.text)).sort((a,b)=>b.height-a.height||a.y-b.y)[0];
      const visibleName=base?nameWords.filter(w=>Math.abs(w.y-base.y)<=Math.max(w.height,base.height)*.95).sort((a,b)=>a.x-b.x).map(w=>w.text).join(" ").trim():"";
      const name=/^(?:Mail$|Delete$|Expires\s+at(?:\s|$))/iu.test(visibleName)?"":visibleName;
      // The right-hand number is visual row evidence only, not a result we import.
      // No OCR name + no corroborating value is insufficient even with a rank.
      if(!name&&!rightWords.length){
        warnings.push("Incomplete or ambiguous registration row near y="+Math.round(rank.y));
        continue;
      }
      const size=Math.round(typicalHeight*5.45);
      const x=Math.round(rankX-size-typicalHeight*.3),y=Math.round(rank.y-typicalHeight*1.35-size/2);
      const avatarRegion=size>=20&&x>=0&&y>=0?{source,x,y,size}:undefined;
      rows.push({nickname:name||"Unreadable nickname",...(!name?{unreadableName:true,registrationAnchor:Math.round(rank.y)}:{}),...(avatarRegion?{avatarRegion}:{}),source});
    }
    if(!ranks.length)warnings.push("No registration rank anchors recognized.");
    warnings.push("Registration rows: "+rows.length+" of "+ranks.length+" detected rank anchors; verify against the screenshot.");

  }
  if(eventType==="alliance_mobilization"){
    // Missions ratios are the row anchors. Use local horizontal regions rather than
    // global line order, because the three podium cards share the same baseline.
    const ratioPattern=/(?:Missions|Задания|Миссии|Задачи)\s*:\s*(\d+)\s*\/\s*(\d+)/iu;
    const heading=lines.find(l=>/(?:Personal Points|Личные очки|Персональные очки)/iu.test(lineText(l))&&/(?:Ranking|Рейтинг|Место)/iu.test(lineText(l)));
    const all=lines.flatMap(l=>l.words);
    const nameAt=(anchor:Word, left:number,right:number)=>{
      const above=lines.filter(l=>l.y<anchor.y&&anchor.y-l.y<=anchor.height*3.5).reverse();
      for(const line of above){
        const text=line.words.filter(w=>w.x>=left&&w.right<=right).map(w=>w.text).join(" ").trim();
        if(/^\s*\[[^\]]+\]\s*\S/u.test(text))return text.replace(/^\s*\[[^\]]+\]\s*/,"");
      }
      return "";
    };
    for(const line of lines){
      // Join adjacent OCR words within each row/card, stopping after the ratio.
      for(let i=0;i<line.words.length;i++){
        const anchor=line.words[i];
        if(!/^(?:Missions|Задания|Миссии|Задачи)/iu.test(anchor.text))continue;
        let value="",end=i;
        for(;end<Math.min(i+8,line.words.length);end++){
          if(end>i&&/^(?:Missions|Задания|Миссии|Задачи)/iu.test(line.words[end].text))break;
          value+=(value?" ":"")+line.words[end].text;
          if(ratioPattern.test(value))break;
        }
        const match=value.match(ratioPattern);
        if(!match){warnings.push("Unreadable missions ratio: "+value);continue}
        const completed=Number(match[1]),total=Number(match[2]);
        if(!Number.isSafeInteger(completed)||!Number.isSafeInteger(total)||completed>total){warnings.push("Invalid missions ratio: "+value);continue}
        const podium=heading?anchor.y<heading.y: false;
        const peers=line.words.filter(w=>/^(?:Missions|Задания|Миссии|Задачи)/iu.test(w.text));
        const index=peers.indexOf(anchor);
        const left=podium?(index>0?(peers[index-1].x+anchor.x)/2:anchor.x-anchor.height*2):anchor.x-anchor.height;
        const right=podium?(index<peers.length-1?(anchor.x+peers[index+1].x)/2+anchor.height*2:anchor.x+anchor.height*12):anchor.x+anchor.height*20;
        const name=nameAt(anchor,left,right);
        const scoreCandidates=all.filter(w=>{
          if(numberFrom(w.text)===undefined||line.words.slice(i,end+1).includes(w))return false;
          return podium?w.y>anchor.y&&w.y-anchor.y<=anchor.height*3&&w.x>=left&&w.right<=right:
            w.x>anchor.x+anchor.height*8&&Math.abs(w.y-anchor.y)<=anchor.height*2;
        });
        if(!name||scoreCandidates.length!==1){warnings.push("Cannot associate missions and points: "+value);continue}
        rows.push({nickname:name,completed,total,points:numberFrom(scoreCandidates[0].text)!,source});
      }
    }
  }
  if(!rows.length)warnings.push("No complete player rows recognized. Check the screenshot and raw text.");
  return {rows,warnings};
}
