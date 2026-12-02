import {t as trUi,translateLabel} from "../lib/i18n";
import type {CanyonSummary} from "../lib/ocrParser";

export function CanyonSummaryView({summary}:{summary:CanyonSummary}){
  return <section className="manual-review" aria-label={trUi("Canyon battle summary")}>
    <h4>{trUi("Legion {legion} · Place {rank} of 3",{legion:summary.legion,rank:summary.rank})}</h4>
    {summary.reported_at&&<p>{trUi("Report: {date}",{date:summary.reported_at.replace("T"," ").replace("Z"," UTC")})}</p>}
    <div className="table-wrap ocr-report-table"><table><thead><tr><th>{trUi("Place")}</th><th>{trUi("Alliance")}</th><th>{trUi("State / Legion")}</th><th>{trUi("Points")}</th></tr></thead><tbody>{summary.teams.map(t=><tr key={t.rank}><td data-field="label" data-label={trUi("Place")}>{t.rank}{t.rank===summary.rank?" · "+trUi("Own"):""}</td><td data-label={trUi("Alliance")}>[{t.tag}] {t.name}</td><td data-label={trUi("State / Legion")}>#{t.state} · {t.legion}</td><td data-field="value" data-label={trUi("Points")}>{t.score.toLocaleString("en-US")}</td></tr>)}</tbody></table></div>
    {summary.stats.length>0&&<div className="table-wrap ocr-report-table"><table><thead><tr><th>{trUi("Statistic")}</th><th>{trUi("Total")}</th><th>{trUi("MVP")}</th></tr></thead><tbody>{summary.stats.map(s=><tr key={s.label}><td data-field="label">{translateLabel(s.label)}</td><td data-field="value" data-label={trUi("Total")}>{s.value}</td><td data-field="mvp" data-label={trUi("MVP")}>{s.mvp? s.mvp+" · "+s.mvp_value:"—"}</td></tr>)}</tbody></table></div>}
  </section>;
}
