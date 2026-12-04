import {t} from "../lib/i18n";
export interface PublicationBlocker{ text:string; label?:string; action?:()=>void }

// Open collapsed review controls and move keyboard focus, not just the viewport.
export function focusPublicationTarget(id:string){
 const target=document.getElementById(id);
 if(!target)return;
 if(target instanceof HTMLDetailsElement)target.open=true;
 const focus=target.matches("details")?target.querySelector<HTMLElement>("summary")??target:target;
 focus.focus({preventScroll:true});
 target.scrollIntoView({block:"start"});
}

export function PublicationReadiness({blocker}:{blocker?:PublicationBlocker}){
 if(!blocker)return null;
 return <div className="notice" role="status" aria-label={t("Publication readiness")}>
  <p>{blocker.text}</p>
  {blocker.action&&blocker.label&&<button type="button" className="button button--quiet" onClick={blocker.action}>{blocker.label}</button>}
 </div>;
}
