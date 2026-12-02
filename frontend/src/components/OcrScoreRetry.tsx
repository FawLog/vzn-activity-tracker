import {t} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import {useState} from "react";
import type {ScoreRegion} from "../lib/ocrParser";
import {readScoreCandidate} from "../lib/ocrScoreRetry";
import type {OcrPreview} from "../lib/api";

export function OcrScoreRetry({image,region,recognize,onChoose}:{image:Blob;region:ScoreRegion;recognize:(image:Blob,region:ScoreRegion)=>Promise<OcrPreview>;onChoose:(points:number)=>void}){
 const [running,setRunning]=useState(false);
 const [candidate,setCandidate]=useState<number>();
 const [note,setNote]=useState("");
 const retry=async()=>{
  if(running)return;
  setRunning(true);setCandidate(undefined);setNote("");
  try{
   const preview=await recognize(image,region);
   const score=readScoreCandidate(preview);
   setCandidate(score);
   if(score===undefined)setNote("No unambiguous number found. Enter the visible score manually.");
  }catch(e){setNote(e instanceof Error?e.message:"Score retry failed.")}
  finally{setRunning(false)}
 };
 return <div className="ocr-score-retry">
  <button type="button" className="button button--quiet" disabled={running} onClick={()=>void retry()}>{t(running?"Reading score…":"Retry score OCR")}</button>
  <small>{t("Only the enlarged score crop is sent to Google Vision. May use one OCR request.")}</small>
  {note&&<small role="status">{displayError(note)}</small>}
  {candidate!==undefined&&<><small role="status">{t("Suggested score: {score}. Compare with the original.",{score:candidate.toLocaleString("en-US")})}</small><button type="button" className="button button--secondary" onClick={()=>onChoose(candidate)}>{t("Use suggested score")}</button></>}
 </div>;
}
