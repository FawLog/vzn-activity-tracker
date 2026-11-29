import {expect,it} from "vitest";
import {diagnosticExport} from "./ocrDiagnostics";
it("exports replayable text and coordinates, not arbitrary fields or raster bytes",()=>{
 const preview={provider:"google_vision",text:"Mail",tokens:[{text:"Mail",vertices:[{x:1,y:2},{x:2,y:2},{x:2,y:3},{x:1,y:3}]}],warnings:[],secret:"not exported"};
 const diagnostic=diagnosticExport("foundry_results","legion_1",[{name:"sample.png",result:preview}],[],{});
 expect(diagnostic.pages[0].preview).toEqual({provider:preview.provider,text:preview.text,tokens:preview.tokens,warnings:[]});
 expect(diagnostic.version).toBe(1);
 expect(JSON.stringify(diagnostic)).not.toContain("not exported");
 expect(diagnostic.pages[0].parsed.rows).toEqual([]);
});
