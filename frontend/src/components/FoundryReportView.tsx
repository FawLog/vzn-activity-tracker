import {t} from "../lib/i18n";
import type {FoundryReport} from "../lib/ocrParser";
export function FoundryReportView({report}:{report:FoundryReport}){
 return <section className="manual-review" aria-label={t("Foundry battle report")}>
  <h4>{report.legion?"Legion "+report.legion+" · ":""}Foundry battle report</h4>
  {report.own_tag&&<p>[{report.own_tag}] {report.own_name} · #{report.own_state}</p>}
  {report.reported_at&&<p>Mail timestamp: {report.reported_at.replace("T"," ")} (as displayed in game)</p>}
  {report.ranking_size&&<p>Observed final ranking position: {report.ranking_size}. Full publication requires scores for every position.</p>}
  {report.stats.length>0&&<div className="table-wrap ocr-report-table"><table><thead><tr><th>{t("Legion tally")}</th><th>{t("Total")}</th><th>{t("MVP")}</th></tr></thead><tbody>{report.stats.map(s=><tr key={s.label}><td data-field="label">{s.label}</td><td data-field="value" data-label={t("Total")}>{s.value.includes(":")?s.value:Number(s.value).toLocaleString("en-US")}</td><td data-field="mvp" data-label={t("MVP")}>{s.mvp_value!=null?(s.mvp||"Unreadable nickname")+" · "+s.mvp_value.toLocaleString("en-US"):"—"}</td></tr>)}</tbody></table></div>}
 </section>;
}
