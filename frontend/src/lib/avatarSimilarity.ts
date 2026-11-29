// Compare existing image assets as a whole; no face detection, embeddings,
// external identity lookup, or automatic account assignment.
export type AvatarSignature=Uint8Array;
export function imageDistance(a:AvatarSignature,b:AvatarSignature):number{
 if(a.length!==b.length||!a.length)return Infinity;
 return a.reduce((sum,n,i)=>sum+Math.abs(n-b[i]),0)/(a.length*255);
}
export function distinctiveImage(a:AvatarSignature):boolean{
 if(a.length<3||a.length%3!==0)return false;
 // Flat colors and nearly uniform placeholder images provide no evidence.
 const pixels=a.length/3,means=[0,0,0];
 a.forEach((v,i)=>means[i%3]+=v/pixels);
 return a.reduce((sum,v,i)=>sum+Math.abs(v-means[i%3]),0)/a.length>=12;
}
export function avatarCandidate(query:AvatarSignature,candidates:{fid:string;signatures:AvatarSignature[]}[]):string|undefined{
 if(!distinctiveImage(query))return;
 const ranked=candidates.map(c=>({fid:c.fid,distance:Math.min(...c.signatures.filter(distinctiveImage).map(s=>imageDistance(query,s)))})).sort((a,b)=>a.distance-b.distance);
 const [first,second]=ranked;
 if(first&&first.distance<=.095&&(!second||second.distance-first.distance>=.025))return first.fid;
}
function signature(image:CanvasImageSource,x:number,y:number,width:number,height:number):AvatarSignature{
 const canvas=document.createElement("canvas");canvas.width=16;canvas.height=16;
 const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw new Error("Canvas unavailable");
 ctx.fillStyle="#808080";ctx.fillRect(0,0,16,16);
 ctx.drawImage(image,x,y,width,height,0,0,16,16);
 const rgba=ctx.getImageData(0,0,16,16).data;
 return Uint8Array.from(rgba.filter((_,i)=>i%4!==3));
}
export function cropSignature(image:CanvasImageSource,x:number,y:number,size:number){return signature(image,x,y,size,size)}
export async function rosterAvatarSignatures(url:string):Promise<AvatarSignature[]>{
 let parsed:URL;
 try{parsed=new URL(url);if(parsed.protocol!=="https:"||parsed.username||parsed.password)return []}catch{return []}
 const image=new Image();
 image.crossOrigin="anonymous";image.referrerPolicy="no-referrer";
 try{
  await new Promise<void>((resolve,reject)=>{
   const timer=window.setTimeout(()=>{image.onload=null;image.onerror=null;image.src="";reject(new Error("Avatar unavailable"))},2500);
   image.onload=()=>{window.clearTimeout(timer);resolve()};
   image.onerror=()=>{window.clearTimeout(timer);reject(new Error("Avatar unavailable"))};
   image.src=parsed.href;
  });
  const min=Math.min(image.naturalWidth,image.naturalHeight);
  if(min<16||image.naturalWidth*image.naturalHeight>4_000_000)return [];
  return [.48,.6,.75,.9].map(scale=>{const size=min*scale;return signature(image,(image.naturalWidth-size)/2,(image.naturalHeight-size)/2,size,size)});
 }catch{return []}
 finally{image.onload=null;image.onerror=null}
}
