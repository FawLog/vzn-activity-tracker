import {useState} from "react";
import type {ScoreRegion} from "../lib/ocrParser";
import {makeScoreCrop,readScoreCandidate} from "../lib/ocrScoreRetry";
import type {OcrPreview} from "../lib/api";

export function OcrScoreRetry({image,region,recognize,onChoose}:{image:Blob;region:ScoreRegion;recognize:(crop:Blob)=>Promise<OcrPreview>;onChoose:(points:number)=>void}){
 const [running,setRunning]=useState(false);
 const [candidate,setCandidate]=useState<number>();
 const [note,setNote]=useState("");
 const retry=async()=>{
  if(running)return;
  setRunning(true);setCandidate(undefined);setNote("");
  try{
   const crop=await makeScoreCrop(image,region);
   const preview=await recognize(crop);
   const score=readScoreCandidate(preview);
   setCandidate(score);
   if(score===undefined)setNote("No unambiguous number found. Enter the visible score manually.");
  }catch(e){setNote(e instanceof Error?e.message:"Score retry failed.")}
  finally{setRunning(false)}
 };
 return <div className="ocr-score-retry">
  <button type="button" className="button button--quiet" disabled={running} onClick={()=>void retry()}>{running?"Reading score…":"Retry score OCR"}</button>
  <small>Only the enlarged score crop is sent to Google Vision. May use one OCR request.</small>
  {note&&<small role="status">{note}</small>}
  {candidate!==undefined&&<><small role="status">Suggested score: {candidate.toLocaleString("en-US")}. Compare with the original.</small><button type="button" className="button button--secondary" onClick={()=>onChoose(candidate)}>Use suggested score</button></>}
 </div>;
}
