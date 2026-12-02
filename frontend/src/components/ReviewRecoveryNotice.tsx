import {t} from "../lib/i18n";
export function ReviewRecoveryNotice({pending,stale,warning,disabled,onRestore,onDiscard,onReset,dirty}:{pending:boolean;stale:boolean;warning:boolean;disabled:boolean;onRestore:()=>void;onDiscard:()=>void;onReset:()=>void;dirty:boolean}){
 return <>
  {pending&&<div className="notice" role="status"><strong>{t("Local publication review found")}</strong><p>{t(stale?"Saved evidence changed. Restore choices only, then review them against current records. Empty-ranking confirmations must be repeated.":"Restore the publication review choices saved in this tab.")}</p><div className="manual-controls"><button type="button" className="button button--secondary" disabled={disabled} onClick={onRestore}>{t("Restore local review")}</button><button type="button" className="button button--quiet" disabled={disabled} onClick={onDiscard}>{t("Discard local review")}</button></div></div>}
  {!pending&&dirty&&<div className="manual-controls"><small>{t("Publication choices are local until published.")}</small><button type="button" className="button button--quiet" disabled={disabled} onClick={onReset}>{t("Reset local review")}</button></div>}
  {warning&&<p role="alert" className="manual-help">{t("Local review recovery is unavailable. Do not leave this page until you finish the review.")}</p>}
 </>;
}
