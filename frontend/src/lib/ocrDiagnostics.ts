import type {OcrPreview} from "./api";
import {parseScreenshot} from "./ocrParser";
import type {ReviewRow} from "./ocrReview";
import type {FoundryImportInfo} from "./ocrParser";

export function diagnosticExport(eventType:string,sessionKey:string,items:{name:string;result:OcrPreview}[],rows:ReviewRow[],report:FoundryImportInfo){
 return {
  format:"vzn-ocr-diagnostics",version:1,eventType,sessionKey,
  pages:items.map(({name,result})=>({name,preview:{provider:result.provider,text:result.text,tokens:result.tokens.map(t=>({text:t.text,vertices:t.vertices.map(v=>({x:v.x,y:v.y}))})),warnings:result.warnings},parsed:parseScreenshot(result,eventType,sessionKey,name)})),
  review:rows.map(({fid,match,include,nickname,rank,points,damage,role,completed,total,source})=>({fid,match,include,nickname,rank,points,damage,role,completed,total,source})),
  report
 };
}
export function downloadDiagnostics(payload:ReturnType<typeof diagnosticExport>){
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
 const url=URL.createObjectURL(blob);
 const a=document.createElement("a");
 a.href=url;a.download="vzn-ocr-diagnostics.json";
 document.body.appendChild(a);a.click();a.remove();
 window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
