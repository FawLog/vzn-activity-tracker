import {getLocale,translateLabel} from "../lib/i18n";
import {t} from "../lib/i18n";
import {gameCatalogText} from "../lib/i18n/game-catalog-text";
import {gameTitleStatus} from "../lib/i18n/game-terms";
import { EventRewards } from "./EventRewards";
import { useState } from "react";
import { catalogVersion, gameEvents, gameEventTitle, eventRepeatLabel, searchGameEvents, type GameEventSummary } from "../lib/game-event-catalog";

function ReferenceText({source}:{source:string}){
  const locale=getLocale();const translated=gameCatalogText(source,locale);
  return <span lang={locale==="ru"&&translated===source?"en":locale}>{translated}</span>;
}

export function EventDescription({event}:{event:GameEventSummary}){return <section className="calendar-event-description" aria-label={t("Event description")}><h3>{t("Event description")}</h3><p><ReferenceText source={event.description}/></p></section>}
export function EventCatalogSummary({event,showDescription=true,showSchedule=true}:{event:GameEventSummary;showDescription?:boolean;showSchedule?:boolean}){
  const locale=getLocale(),titleStatus=gameTitleStatus(event.id,locale);
  return <div className="game-catalog-summary">
    {showDescription&&<p><ReferenceText source={event.description}/></p>}
    {locale==="ru"&&titleStatus==="community"&&<small>{t("Community title; check the name in the game client. English: {name}.",{name:event.name})}</small>}
    {locale==="ru"&&titleStatus==="provisional"&&<small>{t("Provisional title approved for the portal; check the name in the game client. English: {name}.",{name:event.name})}</small>}
    {locale==="ru"&&titleStatus==="original"&&<small>{t("Russian title not verified; the original English name is retained.")}</small>}
    {showSchedule&&<><p><strong>{t("Game reference:")}</strong> {event.frequency?<ReferenceText source={event.frequency}/>:t("Frequency unavailable")} · {event.duration?<ReferenceText source={event.duration}/>:t("Duration unavailable")}</p>
    <p>{eventRepeatLabel(event)}. {t("Not a confirmed state schedule.")}</p>
    {!!event.schedule?.runs?.length&&<ul>{event.schedule.runs.map((run,i)=><li key={i}>{run.label?gameCatalogText(run.label,locale)+": ":""}{run.length} {translateLabel(run.unit)}{run.startWeekday?" · "+translateLabel(run.startWeekday):""}{run.startTimeUtc?" · "+run.startTimeUtc+" UTC":""}</li>)}</ul>}</>}
    {!!event.requirements?.length&&<details><summary>{t("Participation requirements")}</summary><ul>{event.requirements.map((requirement,i)=><li key={i}><ReferenceText source={requirement}/></li>)}</ul></details>}
    {!!event.phases?.length&&<details><summary>{t("Game phases")}</summary><ul>{event.phases.map((phase,i)=><li key={i}><strong><ReferenceText source={phase.name}/></strong>: <ReferenceText source={phase.description}/></li>)}</ul></details>}
    {!!event.stages.length&&<details><summary>{t("Scoring stage names")}</summary><ol>{event.stages.map((stage,i)=><li key={stage.id+"-"+i}>{stage.id}: {stage.name?<ReferenceText source={stage.name}/>:t("Stage name unavailable")}</li>)}</ol></details>}
    {(event.dayCount>0||event.missionCount>0||event.hasVariants)&&<p>{t("Reference data available: {details}. See tasks and rewards below.",{details:[event.dayCount?t("Scoring stages: {n}",{n:event.dayCount}):null,event.missionCount?t("Missions: {n}",{n:event.missionCount}):null,event.hasVariants?t("event variants"):null].filter(Boolean).join(" · ")})}</p>}
    <details><summary>{t("Tasks and rewards")}</summary><EventRewards key={event.id} event={event}/></details>
    {showSchedule&&event.scheduleOverride&&<p><a href={event.scheduleOverride.source} target="_blank" rel="noreferrer">{t("Schedule supplement")}</a> · {t("checked {date}.",{date:event.scheduleOverride.checkedOn})} <ReferenceText source={event.scheduleOverride.note}/></p>}
    <small>{t("Source: whiteout-survival-data {version}. Verify against the in-game event.",{version:catalogVersion})}</small>
  </div>;
}
export function GameEventCatalog({onClose}:{onClose:()=>void}){
  const [query,setQuery]=useState("");
  const [category,setCategory]=useState("all");
  const [selected,setSelected]=useState<string|null>(null);
  const items=searchGameEvents(query,category);
  const categories=[...new Set(gameEvents.map(e=>e.category))].sort();
  return <section className="data-panel calendar-editor game-catalog" aria-label={t("Game event catalog")}>
    <div className="calendar-controls"><h2>{t("Game event catalog")}</h2><button className="button button--quiet" onClick={onClose}>{t("Close catalog")}</button></div>
    <p>{t("Game reference only. Entries do not create or confirm scheduled events.")}</p>
    <div className="calendar-editor-fields">
      <label>{t("Find game event")}<input value={query} onChange={e=>{setQuery(e.target.value);setSelected(null);}} placeholder={t("Search events")}/></label>
      <label>{t("Event category")}<select value={category} onChange={e=>{setCategory(e.target.value);setSelected(null);}}><option value="all">{t("All categories")}</option>{categories.map(c=><option key={c} value={c}>{translateLabel(c)}</option>)}</select></label>
    </div>
    <p>{t("{shown} of {total} events · {scheduled} with schedule data",{shown:items.length,total:gameEvents.length,scheduled:gameEvents.filter(e=>e.schedule).length})}</p>
    <div className="game-catalog-list">{items.map(event=><div key={event.id} className="game-catalog-item">
      <button className="game-catalog-row" aria-expanded={selected===event.id} onClick={()=>setSelected(selected===event.id?null:event.id)}>
        {event.icon&&<img src={event.icon} width={32} height={32} alt="" loading="lazy"/>}
        <span><strong lang={getLocale()==="ru"&&gameTitleStatus(event.id,"ru")==="original"?"en":getLocale()}>{gameEventTitle(event)}</strong><small>{translateLabel(event.category)} · {eventRepeatLabel(event)}</small></span>
      </button>
      {selected===event.id&&<EventCatalogSummary event={event}/>}
    </div>)}</div>
    {!items.length&&<p>{t("No matching game events.")}</p>}
  </section>;
}
