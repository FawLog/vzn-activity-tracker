import {expect,it} from "vitest";
import {avatarCandidate,distinctiveImage,imageDistance} from "./avatarSimilarity";
const pattern=Uint8Array.from({length:16*16*3},(_,i)=>Math.floor(i/3)%16<8?15:230);
const other=Uint8Array.from(pattern,n=>255-n);
it("matches only distinctive whole images and rejects ambiguous identical assets",()=>{
 expect(distinctiveImage(pattern)).toBe(true);
 expect(imageDistance(pattern,pattern)).toBe(0);
 expect(avatarCandidate(pattern,[{fid:"a",signatures:[pattern]},{fid:"b",signatures:[other]}])).toBe("a");
 expect(avatarCandidate(pattern,[{fid:"a",signatures:[pattern]},{fid:"b",signatures:[pattern]}])).toBeUndefined();
 expect(avatarCandidate(new Uint8Array(pattern.length).fill(100),[{fid:"a",signatures:[pattern]}])).toBeUndefined();
 expect(avatarCandidate(pattern,[{fid:"a",signatures:[other]}])).toBeUndefined();
});
