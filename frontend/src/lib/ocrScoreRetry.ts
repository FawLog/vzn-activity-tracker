import type {OcrPreview} from "./api";
import type {ScoreRegion} from "./ocrParser";

// Strictly one numeric text line; never coerce O, missing text or ambiguous
// multiple numbers into zero. Crop retry is only a suggested correction.
export function readScoreCandidate(preview:OcrPreview):number|undefined{
 if(preview.warnings.length)return;
 const text=preview.text.trim();
 if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text))return;
 const n=Number(text.replaceAll(",",""));
 if(!Number.isSafeInteger(n)||n<0)return;
 const tokens=preview.tokens.map(t=>t.text.trim()).filter(Boolean).join("");
 if(tokens!==text)return;
 return n;
}
export async function makeScoreCrop(image:Blob,region:ScoreRegion):Promise<Blob>{
 const bitmap=await createImageBitmap(image);
 try{
  const {x,y,width,height}=region;
  if(![x,y,width,height].every(Number.isFinite)||x<0||y<0||width<8||height<8||x+width>bitmap.width||y+height>bitmap.height||bitmap.width*bitmap.height>24_000_000)throw new Error("Score crop is incomplete.");
  const canvas=document.createElement("canvas");
  const scale=Math.min(3,1200/Math.max(width,height));
  canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if(!ctx)throw new Error("Image preparation unavailable.");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(bitmap,x,y,width,height,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  for(let i=0;i<pixels.data.length;i+=4){
   const gray=.299*pixels.data[i]+.587*pixels.data[i+1]+.114*pixels.data[i+2];
   const contrast=Math.max(0,Math.min(255,(gray-128)*1.6+128));
   pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=contrast;
  }
  ctx.putImageData(pixels,0,0);
  return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("Cannot encode score crop.")),"image/png"));
 }finally{bitmap.close()}
}
