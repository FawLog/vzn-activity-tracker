import type {FoundryReport} from "../lib/ocrParser";
export function FoundryReportView({report}:{report:FoundryReport}){
 return <section className="manual-review" aria-label="Foundry battle report">
  <h4>{report.legion?"Legion "+report.legion+" · ":""}Foundry battle report</h4>
  {report.own_tag&&<p>[{report.own_tag}] {report.own_name} · #{report.own_state}</p>}
  {report.reported_at&&<p>Mail timestamp: {report.reported_at.replace("T"," ")} (as displayed in game)</p>}
  {report.ranking_size&&<p>Observed final ranking position: {report.ranking_size}. Full publication requires scores for every position.</p>}
  {report.stats.length>0&&<div className="table-wrap"><table><thead><tr><th>Legion tally</th><th>Total</th><th>MVP</th></tr></thead><tbody>{report.stats.map(s=><tr key={s.label}><td>{s.label}</td><td>{s.value.includes(":")?s.value:Number(s.value).toLocaleString("en-US")}</td><td>{s.mvp_value!=null?(s.mvp||"Unreadable nickname")+" · "+s.mvp_value.toLocaleString("en-US"):"—"}</td></tr>)}</tbody></table></div>}
 </section>;
}
