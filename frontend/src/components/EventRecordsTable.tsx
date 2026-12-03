import {CheckCircle2,CircleAlert} from "lucide-react";
import {t,translateLabel} from "../lib/i18n";
import {eventLabel,formatDate} from "../lib/format";
import {navigate} from "../lib/router";
import type {EventRecord} from "../lib/types";
import {EventIcon} from "./EventIcon";

// The overview and history must not maintain separate event row layouts.
// Preserve their existing status icons / arrow and use the same record fields.
export function EventRecordsTable({records,variant}:{records:EventRecord[];variant:"recent"|"history"}){
 const history=variant==="history";
 return <div className={"table-wrap event-records-table"+(history?" event-history-table":"")} role="region" aria-label={t("Scrollable event records")} tabIndex={0}>
  <table role="table"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">{t("Event")}</th><th scope="col" role="columnheader">{t("Date")}</th><th scope="col" role="columnheader">{t("Status")}</th><th scope="col" role="columnheader" className="number-cell">{t("Participants")}</th>{history&&<th/>}</tr></thead>
  <tbody role="rowgroup">{records.map(record=><tr role="row" key={record.id} className="clickable-row">
   <td role="cell"><button className="table-link event-name" onClick={()=>navigate("/events/"+encodeURIComponent(record.id))}><EventIcon eventType={record.event_type}/><span className="event-history-name-text">{eventLabel(record.event_type)}</span></button></td>
   <td role="cell" className="event-history-date">{formatDate(record.occurred_on)}</td>
   <td role="cell" className="event-history-status"><span className={`status status--${record.status}`}>{!history&&(record.status==="published"?<CheckCircle2 size={13} aria-hidden="true"/>:<CircleAlert size={13} aria-hidden="true"/>)}<span>{translateLabel(record.status)}</span></span></td>
   <td role="cell" className="number-cell"><span className="event-record-count">{record.participant_count??"—"}{record.registered_count!=null&&record.participant_count!=null?` / ${record.registered_count}`:""}</span><small className="table-subline">{record.registered_count!=null?t("Attended / Registered"):translateLabel(record.participant_label??"")}{record.participant_complete===false&&record.participant_count!=null&&<> · <span className="event-partial">{t("Partial")}</span></>}</small></td>
   {history&&<td className="row-arrow" aria-hidden="true">→</td>}
  </tr>)}</tbody></table>
 </div>;
}
