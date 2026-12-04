import {t,translateLabel} from "../lib/i18n";
import type { Counts, Outcome } from "../lib/analytics";
export function PeriodSelect({days,onChange}:{days:number;onChange:(days:number)=>void}){return <label>{t("Period (UTC)")}<select aria-label={t("Period (UTC)")} value={days} onChange={e=>onChange(Number(e.target.value))}>{[7,14,30,60,90,365].map(n=><option key={n} value={n}>{t("Last {n} days",{n})}</option>)}</select></label>}
export function CountCell({counts,positiveLabel="confirmed",visual=false}:{counts?:Counts;positiveLabel?:string;visual?:boolean}){if(visual)return <VisualCountCell counts={counts} positiveLabel={positiveLabel}/>;return <span className="activity-cell">{!counts?.known?<span className="activity-unknown">—</span>:<><strong>{counts.positive}/{counts.known}</strong> <span>({counts.rate}%)</span></>}<small>{counts?counts.positive+" "+translateLabel(positiveLabel)+" · "+counts.negative+" "+t("negative")+" · "+counts.unknown+" "+t("unknown")+" · "+counts.excused+" "+t("excused"):t("No evidence")}</small></span>}
export function OutcomeText({value,registration=false}:{value:Outcome;registration?:boolean}){return <span className={"activity-"+value}>{t(value==="positive"?(registration?"Registered":"Present"):value==="negative"?(registration?"Not registered":"Absent"):value==="excused"?"Excused / no duty":"Unknown")}</span>}

// Visual encoding of existing counts, never a new score or a performance threshold.
function VisualCountCell({counts,positiveLabel}:{counts?:Counts;positiveLabel:string}){
 const known=counts?.known??0;
 const share=known>0&&counts?Math.max(0,Math.min(100,100*counts.positive/known)):0;
 return <span className="activity-count-visual">
  {counts&&known>0?<><span className="activity-count-main"><strong>{counts.positive}/{known}</strong><span>{counts.rate===null?"—":counts.rate+"%"}</span></span><span className="activity-outcome-track" aria-hidden="true"><span className="activity-outcome-positive" style={{width:share+"%"}}/><span className="activity-outcome-negative" style={{width:(100-share)+"%"}}/></span></>:<span className="activity-unknown">—</span>}
  {counts?<small className="activity-count-detail"><span className={counts.positive>0?"activity-positive":undefined}>{counts.positive} {translateLabel(positiveLabel)}</span>{" · "}<span className={counts.negative>0?"activity-negative":undefined}>{counts.negative} {t("negative")}</span>{" · "}<span className="activity-unknown">{counts.unknown} {t("unknown")}</span>{" · "}<span className={counts.excused>0?"activity-excused":undefined}>{counts.excused} {t("excused")}</span></small>:<small className="activity-count-detail">{t("No evidence")}</small>}
 </span>
}
