import {getLocale} from "../lib/i18n";
import {gameCatalogText} from "../lib/i18n/game-catalog-text";
import {gameRewardName} from "../lib/i18n/game-items";
import {t as trUi} from "../lib/i18n";
import {useState} from "react";
import {compareActions,numberLabel,rankingTables,scoringDays,type EventDetailsData,type Reward,type StageData,type Milestone,type Rank,type Tier,type Mission} from "../lib/event-rewards";
import type {GameEventSummary} from "../lib/game-event-catalog";

const refText=(source:string)=>gameCatalogText(source,getLocale());
function ReferenceText({source}:{source:string}){const value=refText(source);return <span lang={getLocale()==="ru"&&value===source?"en":getLocale()}>{value}</span>}
function RewardList({items}:{items?:Reward[]}){
  return items?.length?<ul className="game-reward-list">{items.map((r,i)=><li key={i}><strong lang={getLocale()==="ru"&&gameRewardName(r,"ru")===r.name?"en":getLocale()}>{gameRewardName(r,getLocale())}</strong> · {numberLabel(r.amount)}{r.note&&<small> · {<ReferenceText source={r.note}/>}</small>}</li>)}</ul>:<p>{trUi("Reward details not available.")}</p>;
}
function Milestones({items,title,unit="points"}:{items?:Milestone[];title:string;unit?:string}){
  if(!items?.length)return null;
  return <section><h4>{title}</h4>{items.map((m,i)=><details key={i}><summary>{m.name?refText(m.name):trUi("Milestone {n}",{n:i+1})} · {numberLabel(m.scoreTotal)} {m.scoreTotal!==undefined?unit:""}</summary><RewardList items={m.rewards}/>{m.note&&<p>{<ReferenceText source={m.note}/>}</p>}</details>)}</section>;
}
function Rankings({rows,title}:{rows?:Rank[];title:string}){
  if(!rows?.length)return null;
  return <details><summary>{title}</summary>{rows.map((r,i)=><details key={i}><summary>{refText(r.groupRanking)}{r.starChange!==undefined?" · "+trUi("Star change: {n}",{n:r.starChange}):""}</summary><RewardList items={r.rewards}/>{r.note&&<p>{<ReferenceText source={r.note}/>}</p>}</details>)}</details>;
}
function Tiers({tiers,unit}:{tiers?:Tier[];unit:string}){
  if(!tiers?.length)return null;
  return <details><summary>{trUi("Reward tiers ({n})",{n:tiers.length})}</summary>{tiers.map((t,i)=><details key={i}><summary>{t.name?refText(t.name):trUi("Tier {n}",{n:i+1})}{t.scoreTotal!==undefined?" · "+numberLabel(t.scoreTotal)+" "+unit:""}</summary>{t.note&&<p>{<ReferenceText source={t.note}/>}</p>}{t.rewards&&<RewardList items={t.rewards}/>}<Milestones title={trUi("Personal rewards")} items={t.milestones} unit={unit}/><Milestones title={trUi("Alliance rewards")} items={t.allianceMilestones} unit={unit}/><Rankings rows={t.rankings} title={trUi("Placement rewards")}/><Rankings rows={t.personalRankings} title={trUi("Personal ranking")}/><Rankings rows={t.allianceRankings} title={trUi("Alliance ranking")}/>{!t.rewards?.length&&!t.rankings?.length&&!t.milestones?.length&&!t.allianceMilestones?.length&&!t.personalRankings?.length&&!t.allianceRankings?.length&&<p>{trUi("Detailed rewards not available.")}</p>}</details>)}</details>;
}
function Missions({items,unit}:{items?:Mission[];unit:string}){
  if(!items?.length)return null;
  return <details><summary>{trUi("Missions ({n})",{n:items.length})}</summary>{items.map((m,i)=><details key={i}><summary>{m.group?refText(m.group)+" · ":""}{refText(m.name)} · {numberLabel(m.points)} {unit}</summary>{m.note&&<p>{<ReferenceText source={m.note}/>}</p>}{m.levelRequirements?.map((l,i)=><p key={i}>{trUi("Level {n}: {requirement}",{n:l.level,requirement:refText(l.requirement)})}</p>)}{m.levels!==undefined&&<p>{trUi("Levels: {n}",{n:m.levels})}</p>}<RewardList items={m.rewards}/></details>)}</details>;
}
export function StageRewards({stage,unit=refText("points")}:{stage:StageData;unit?:string}){
  return <div className="game-event-rewards">
    {stage.victoryPoints!==undefined&&<p>{trUi("Victory points: {n}",{n:numberLabel(stage.victoryPoints)})}</p>}
    {stage.note&&<p>{<ReferenceText source={stage.note}/>}</p>}
    <h4>{trUi("Scoring tasks")}</h4>
    {stage.scoring?.length?<div className="game-reward-scroll"><table><thead><tr><th scope="col">{trUi("Action (source units)")}</th><th scope="col">{unit}</th></tr></thead><tbody>{stage.scoring.map((r,i)=><tr key={i}><td>{<ReferenceText source={r.action}/>}{r.note&&<small> · {<ReferenceText source={r.note}/>}</small>}</td><td>{numberLabel(r.points)}</td></tr>)}</tbody></table></div>:<p>{trUi("Scoring data not available.")}</p>}
    <Milestones title={trUi("Personal milestones")} items={stage.milestones} unit={unit}/>
    <Milestones title={trUi("Alliance milestones")} items={stage.allianceMilestones} unit={unit}/>
  </div>;
}
export function EventRewards({event,eventType,phase}:{event:GameEventSummary;eventType?:string;phase?:string}){
  const [version,setVersion]=useState("");
  const [selected,setSelected]=useState("");
  const [query,setQuery]=useState("");
  const data=event.details;
  const variant=data.versions?.find(v=>v.name===version);
  const current:EventDetailsData=variant?{...data,...variant,versions:undefined}:data;
  const days=scoringDays(current,eventType,phase);
  const stage=days.find(d=>String(d.day)===selected)??days[0];
  const unit=refText(current.scoreUnit??"points");
  const missionUnit=current.missionPointsLabel?refText(current.missionPointsLabel):unit;
  const comparison=compareActions(days).filter(r=>[r.action,refText(r.action)].some(label=>label.toLowerCase().includes(query.trim().toLowerCase())));
  const available=days.length||data.missions?.length||data.versions?.length||data.tiers?.length||data.rewards?.length||data.personalRankings?.length||data.allianceRankings?.length||data.allianceRankingUpdates?.length||data.expertTiers?.length||data.damageRewards?.length||data.pointLevels?.length;
  if(!available)return null;
  return <section className="game-event-rewards" aria-label={trUi("Event tasks and rewards")}>
    <h3>{trUi("Event tasks & rewards")}</h3>
    <p>{trUi("Game reference only. Verify your state, event version and expert bonuses in game. Missing values are not zero.")}</p>
    {!!data.versions?.length&&<label>{trUi("Event version")}<select value={version} onChange={e=>{setVersion(e.target.value);setSelected("");}}><option value="">{trUi("Select version explicitly")}</option>{data.versions.map(v=><option key={v.name} value={v.name}>{refText(v.name)}</option>)}</select></label>}
    {variant?.note&&<p>{<ReferenceText source={variant.note}/>}</p>}
    {!!days.length&&<><label>{trUi("Scoring stage")}<select value={String(stage.day)} onChange={e=>setSelected(e.target.value)}>{days.map((d,i)=><option key={i} value={String(d.day)}>{d.day} · {d.name?refText(d.name):trUi("Stage name unavailable")}</option>)}</select></label><StageRewards stage={stage} unit={unit}/></>}
    {days.length>1&&<details><summary>{trUi("Compare scoring across stages")}</summary><p>{trUi("Exact action wording and source units only. A dash means not listed or ambiguous; never assume zero. Points across different events are not equivalent rewards.")}</p><label>{trUi("Find action")}<input value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="game-reward-scroll"><table><thead><tr><th scope="col">{trUi("Action")}</th>{days.map((d,i)=><th key={i} scope="col">{d.day}</th>)}</tr></thead><tbody>{comparison.map((r,i)=><tr key={i}><td>{<ReferenceText source={r.action}/>}</td>{r.values.map((v,j)=><td key={j}>{v===null?"—":numberLabel(v)}</td>)}</tr>)}</tbody></table></div>{!comparison.length&&<p>{trUi("No matching actions.")}</p>}</details>}
    <Missions items={current.missions} unit={missionUnit}/>
    <Tiers tiers={current.tiers} unit={unit}/>
    {rankingTables(current).map((r,i)=><Rankings key={i} title={refText(r.name)} rows={r.rankings}/>)}
    {!!current.rewards?.length&&<details><summary>{trUi("General event rewards")}</summary><RewardList items={current.rewards}/></details>}
    {!!current.expertTiers?.length&&<details><summary>{trUi("Expert extra tiers")}</summary>{current.expertTiers.map((t,i)=><details key={i}><summary>{t.expertId} · {<ReferenceText source={t.skill}/>} · {trUi("Tier {n}",{n:t.tier})} · {trUi("Skill level {n}",{n:t.unlockSkillLevel})}</summary>{t.thresholds?.length?t.thresholds.map((v,j)=><p key={j}>{trUi("Stages {days}: {n} points",{days:v.days.join(", "),n:numberLabel(v.scoreTotal)})}</p>):<p>{trUi("Point threshold not available.")}</p>}<RewardList items={t.rewards}/></details>)}</details>}
    {!!current.damageRewards?.length&&<details><summary>{trUi("Per-run damage rewards")}</summary><p>{trUi("Source does not define which adjacent range owns the exact boundary.")}</p>{current.damageRewards.map((t,i)=><details key={i}><summary>{numberLabel(t.minDamage)} — {t.maxDamage===undefined?trUi("and above"):numberLabel(t.maxDamage)}</summary><RewardList items={t.rewards}/></details>)}</details>}
    {!!current.pointLevels?.length&&<details><summary>{trUi("Personal and alliance point levels")}</summary>{current.pointLevels.map((t,i)=><details key={i}><summary>{trUi("Level {n}",{n:t.level??i+1})} · {trUi("Personal {n}",{n:numberLabel(t.personalPoints)})} · {trUi("Alliance {n}",{n:numberLabel(t.alliancePoints)})}</summary><RewardList items={t.rewards??(t.reward?[t.reward]:undefined)}/>{t.note&&<p>{<ReferenceText source={t.note}/>}</p>}</details>)}</details>}
  </section>;
}
