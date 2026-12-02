import {t,translateLabel} from "./i18n";
import {useLayoutEffect,useRef} from "react";

type Confirmation={title:string;message:string;confirmLabel:string;danger?:boolean};
type DatePrompt={title:string;label:string;value:string};
type Request=({kind:"confirm"}&Confirmation)|({kind:"date"}&DatePrompt);
let openDialog:HTMLDialogElement|null=null;
let sequence=0;

// One native modal at a time. Never interpret dismiss, Escape, history navigation,
// unmount, scope change or a failed showModal as approval.
export function useActionDialog(scope:string){
  const owner=useRef<{active:boolean;cancel:(()=>void)|null}>({active:false,cancel:null});
  useLayoutEffect(()=>{
    const state=owner.current;
    state.active=true;
    return()=>{state.active=false;state.cancel?.();};
  },[scope]);
  function request(options:Request):Promise<string|null>{
    const state=owner.current;
    if(!state.active||openDialog)return Promise.resolve(null);
    return new Promise(resolve=>{
      const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
      const dialog=document.createElement("dialog");
      const id="action-dialog-"+(++sequence);
      dialog.className="action-dialog";
      dialog.setAttribute("aria-labelledby",id+"-title");
      dialog.setAttribute("aria-describedby",id+"-description");
      const form=document.createElement("form");
      form.className="action-dialog-content";
      const heading=document.createElement("h2");
      heading.id=id+"-title";heading.textContent=translateLabel(options.title);
      const description=document.createElement("p");
      description.id=id+"-description";
      description.textContent=options.kind==="confirm"?translateLabel(options.message):t("Choose the corrected event date. You will review the change before saving.");
      const actions=document.createElement("div");
      actions.className="action-dialog-actions";
      const cancel=document.createElement("button");
      cancel.type="button";cancel.className="action-dialog-cancel";cancel.textContent=t("Cancel");
      cancel.autofocus=true;
      const approve=document.createElement("button");
      approve.type=options.kind==="date"?"submit":"button";
      approve.className="action-dialog-approve"+(options.kind==="confirm"&&options.danger?" action-dialog-danger":"");
      approve.textContent=options.kind==="confirm"?translateLabel(options.confirmLabel):t("Continue");
      let input:HTMLInputElement|null=null;
      form.append(heading,description);
      if(options.kind==="date"){
        const label=document.createElement("label");
        label.textContent=translateLabel(options.label);
        input=document.createElement("input");input.type="date";input.required=true;input.value=options.value;
        label.append(input);form.append(label);
      }
      actions.append(cancel,approve);form.append(actions);dialog.append(form);
      let settled=false;
      const finish=(value:string|null)=>{
        if(settled)return;
        settled=true;
        window.removeEventListener("popstate",dismiss,true);
        window.removeEventListener("pagehide",dismiss);
        if(state.cancel===dismiss)state.cancel=null;
        if(dialog.open)dialog.close();
        dialog.remove();
        if(openDialog===dialog)openDialog=null;
        if(previous?.isConnected)previous.focus({preventScroll:true});
        resolve(state.active?value:null);
      };
      const dismiss=()=>finish(null);
      state.cancel=dismiss;openDialog=dialog;
      cancel.addEventListener("click",dismiss);
      dialog.addEventListener("cancel",e=>{e.preventDefault();dismiss();});
      dialog.addEventListener("close",dismiss);
      approve.addEventListener("click",()=>{if(options.kind==="confirm")finish("confirmed");});
      form.addEventListener("submit",e=>{
        e.preventDefault();
        if(options.kind==="date"&&input?.value&&input.checkValidity())finish(input.value);
      });
      window.addEventListener("popstate",dismiss,true);
      window.addEventListener("pagehide",dismiss);
      document.body.append(dialog);
      try{dialog.showModal();cancel.focus({preventScroll:true});}catch{dismiss();}
    });
  }
  return {
    confirmAction:async(options:Confirmation)=>(await request({kind:"confirm",...options}))==="confirmed",
    promptDate:(title:string,label:string,value:string)=>request({kind:"date",title,label,value}),
  };
}
