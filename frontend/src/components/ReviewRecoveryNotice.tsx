export function ReviewRecoveryNotice({pending,stale,warning,disabled,onRestore,onDiscard,onReset,dirty}:{pending:boolean;stale:boolean;warning:boolean;disabled:boolean;onRestore:()=>void;onDiscard:()=>void;onReset:()=>void;dirty:boolean}){
 return <>
  {pending&&<div className="notice" role="status"><strong>Local publication review found</strong><p>{stale?"Saved evidence changed. Restore choices only, then review them against current records. Empty-ranking confirmations must be repeated.":"Restore the roster, exceptions and publication choices saved in this tab."}</p><div className="manual-controls"><button type="button" className="button button--secondary" disabled={disabled} onClick={onRestore}>Restore local review</button><button type="button" className="button button--quiet" disabled={disabled} onClick={onDiscard}>Discard local review</button></div></div>}
  {!pending&&dirty&&<div className="manual-controls"><small>Publication choices are local until published.</small><button type="button" className="button button--quiet" disabled={disabled} onClick={onReset}>Reset local review</button></div>}
  {warning&&<p role="alert" className="manual-help">Local review recovery is unavailable. Do not leave this page until you finish the review.</p>}
 </>;
}
