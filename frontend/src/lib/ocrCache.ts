import type {OcrPreview} from "./api";

export class OcrPreviewCache {
 private entries=new Map<string,{preview:OcrPreview;expires:number;bytes:number}>();
 private bytes=0;
 private generation=0;
 constructor(private maxBytes=8*1024*1024,private ttl=15*60*1000,private now=()=>Date.now()){}
 clear(){this.entries.clear();this.bytes=0;this.generation++}
 private remove(key:string){const entry=this.entries.get(key);if(entry){this.bytes-=entry.bytes;this.entries.delete(key)}}
 async recognize(scope:string,image:Blob,load:()=>Promise<OcrPreview>):Promise<{preview:OcrPreview;cached:boolean}>{
  const generation=this.generation;
  let key:string|undefined;
  try{
   const hash=await crypto.subtle.digest("SHA-256",await image.arrayBuffer());
   key=JSON.stringify([scope,image.type,Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("")]);
  }catch{/* unavailable crypto: use normal authorized OCR */}
  if(generation!==this.generation)key=undefined;
  if(key){
   const hit=this.entries.get(key);
   if(hit&&hit.expires>this.now()){
    this.entries.delete(key);this.entries.set(key,hit);
    return {preview:hit.preview,cached:true};
   }
   this.remove(key);
  }
  const preview=await load();
  if(key&&generation===this.generation&&preview.tokens.length&&preview.text.trim()&&preview.warnings.length===0){
   const bytes=JSON.stringify(preview).length*2;
   if(bytes<=this.maxBytes){
    for(const [old,v] of this.entries)if(v.expires<=this.now())this.remove(old);
    this.remove(key);
    while(this.entries.size>=64||this.bytes+bytes>this.maxBytes){const oldest=this.entries.keys().next().value;if(oldest===undefined)break;this.remove(oldest)}
    this.entries.set(key,{preview,bytes,expires:this.now()+this.ttl});this.bytes+=bytes;
   }
  }
  return {preview,cached:false};
 }
}
const cache=new OcrPreviewCache();
export const clearOcrCache=()=>cache.clear();
export const cachedOcrPreview=(scope:string,image:Blob,load:()=>Promise<OcrPreview>)=>cache.recognize(scope,image,load);
