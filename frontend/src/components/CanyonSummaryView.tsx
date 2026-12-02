import {t} from "../lib/i18n";
import type {CanyonSummary} from "../lib/ocrParser";

export function CanyonSummaryView({summary}:{summary:CanyonSummary}){
  return <section className="manual-review" aria-label={t("Canyon battle summary")}>
    <h4>Legion {summary.legion} · Place {summary.rank} of 3</h4>
    {summary.reported_at&&<p>Report: {summary.reported_at.replace("T"," ").replace("Z"," UTC")}</p>}
    <div className="table-wrap ocr-report-table"><table><thead><tr><th>{t("Place")}</th><th>{t("Alliance")}</th><th>{t("State / Legion")}</th><th>{t("Points")}</th></tr></thead><tbody>{summary.teams.map(t=><tr key={t.rank}><td data-field="label" data-label={t("Place")}>{t.rank}{t.rank===summary.rank?" · Own":""}</td><td data-label={t("Alliance")}>[{t.tag}] {t.name}</td><td data-label={t("State / Legion")}>#{t.state} · {t.legion}</td><td data-field="value" data-label={t("Points")}>{t.score.toLocaleString("en-US")}</td></tr>)}</tbody></table></div>
    {summary.stats.length>0&&<div className="table-wrap ocr-report-table"><table><thead><tr><th>{t("Statistic")}</th><th>{t("Total")}</th><th>{t("MVP")}</th></tr></thead><tbody>{summary.stats.map(s=><tr key={s.label}><td data-field="label">{s.label}</td><td data-field="value" data-label={t("Total")}>{s.value}</td><td data-field="mvp" data-label={t("MVP")}>{s.mvp? s.mvp+" · "+s.mvp_value:"—"}</td></tr>)}</tbody></table></div>}
  </section>;
}
