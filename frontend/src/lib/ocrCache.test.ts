// @vitest-environment node
import {expect,it,vi} from "vitest";
import {OcrPreviewCache} from "./ocrCache";
const preview={provider:"google_vision",text:"A",tokens:[{text:"A",vertices:[]}],warnings:[]};
it("caches exact upload bytes within one scope only; expires and clears",async()=>{
  let now=0;const cache=new OcrPreviewCache(100000,100,()=>now);
  const a=new Blob(["a"],{type:"image/png"}),b=new Blob(["b"],{type:"image/png"}),load=vi.fn(async()=>preview);
  expect((await cache.recognize("a",a,load)).cached).toBe(false);
  expect((await cache.recognize("a",new Blob(["a"],{type:"image/png"}),load)).cached).toBe(true);
  expect((await cache.recognize("b",a,load)).cached).toBe(false);
  expect((await cache.recognize("a",b,load)).cached).toBe(false);
  now=101;expect((await cache.recognize("a",a,load)).cached).toBe(false);
  cache.clear();expect((await cache.recognize("a",a,load)).cached).toBe(false);
  expect(load).toHaveBeenCalledTimes(5);
});
it("does not cache failed or empty results, or repopulate after auth invalidation",async()=>{
  const cache=new OcrPreviewCache(),image=new Blob(["a"]);
  await expect(cache.recognize("scope",image,async()=>{throw new Error("failed")})).rejects.toThrow("failed");
  const empty=async()=>({...preview,text:"",tokens:[]});
  expect((await cache.recognize("scope",image,empty)).cached).toBe(false);
  expect((await cache.recognize("scope",image,empty)).cached).toBe(false);
  await cache.recognize("scope",image,async()=>{cache.clear();return preview});
  expect((await cache.recognize("scope",image,async()=>preview)).cached).toBe(false);
});

it("falls back to fresh recognition when Web Crypto is unavailable",async()=>{
 vi.stubGlobal("crypto",undefined);
 try{
  const cache=new OcrPreviewCache(),image=new Blob(["same"]),load=vi.fn(async()=>preview);
  expect((await cache.recognize("scope",image,load)).cached).toBe(false);
  expect((await cache.recognize("scope",image,load)).cached).toBe(false);
  expect(load).toHaveBeenCalledTimes(2);
 }finally{vi.unstubAllGlobals()}
});
