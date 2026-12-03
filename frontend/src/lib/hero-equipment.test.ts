import {expect, it} from "vitest";
import {heroEquipmentArt} from "./hero-equipment";

it("renders different assets for the same slot and troop at different rarities",()=>{
  const base = {name:"Goggles", slot:"helmet", troop:"Infantry"};
  expect(heroEquipmentArt({...base, quality:"Epic Gear"})).toMatchObject({quality:"epic", sprite:3});
  expect(heroEquipmentArt({...base, quality:"Mythic Gear"})).toMatchObject({quality:"mythic", sprite:4});
  expect(heroEquipmentArt({...base, quality:2})).toMatchObject({quality:"uncommon", sprite:1});
  expect(heroEquipmentArt({...base, quality:5, quality_key:"legendary", red:true})).toMatchObject({quality:"legendary", sprite:4});
  expect(heroEquipmentArt({...base, quality:5, enhancement_level:100, refine_level:10}).quality).toBe("mythic");
  expect(heroEquipmentArt({...base, quality:5, enhancement_level:101}).quality).toBe("legendary");
});

it("uses the supplied class, slot and catalog ID, and never invents missing rarity",()=>{
  expect(heroEquipmentArt({name:"Pioneer Boots", eid:"1042401"})).toEqual({slot:"boots", troop:"lancer", quality:"epic", sprite:53});
  expect(heroEquipmentArt({name:"Goggles", sid:1, troop:"3", quality_key:"blue"})).toMatchObject({quality:"rare", sprite:12});
  expect(heroEquipmentArt({name:"Unknown", eid:"1050011", slot:"helmet", troop:"infantry", quality:"?"})).toMatchObject({quality:undefined, sprite:undefined});
  expect(heroEquipmentArt({name:"Unknown", quality:"Epic Gear"})).toMatchObject({quality:"epic", sprite:undefined});
});
