import {t,translateLabel} from "../lib/i18n";
import type {FoundryReport} from "../lib/ocrParser";
export function FoundryReportView({report}:{report:FoundryReport}){
 return <section className="manual-review" aria-label={t("Foundry battle report")}>
  <h4>{report.legion?t("Legion {number}",{number:report.legion})+" · ":""}{t("Foundry battle report")}</h4>
  {report.own_tag&&<p>[{report.own_tag}] {report.own_name} · #{report.own_state}</p>}
  {report.reported_at&&<p>{t("Mail timestamp: {date} (as displayed in game)",{date:report.reported_at.replace("T"," ")})}</p>}
  {report.ranking_size&&<p>{t("Observed final ranking position: {rank}. Full publication requires scores for every position.",{rank:report.ranking_size})}</p>}
  {report.stats.length>0&&<div className="table-wrap ocr-report-table"><table><thead><tr><th>{t("Legion tally")}</th><th>{t("Total")}</th><th>{t("MVP")}</th></tr></thead><tbody>{report.stats.map(s=><tr key={s.label}><td data-field="label">{translateLabel(s.label)}</td><td data-field="value" data-label={t("Total")}>{s.value.includes(":")?s.value:Number(s.value).toLocaleString("en-US")}</td><td data-field="mvp" data-label={t("MVP")}>{s.mvp_value!=null?(s.mvp||t("Unreadable nickname"))+" · "+s.mvp_value.toLocaleString("en-US"):"—"}</td></tr>)}</tbody></table></div>}
 </section>;
}
