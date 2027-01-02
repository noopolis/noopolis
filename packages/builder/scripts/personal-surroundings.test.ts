import { expect,test } from "vitest";
import { localDuties, mealAtHand, readyDrink } from "./personal-surroundings.ts";
import type { Nearby } from "./personal-types.ts";

const counter: Nearby = { jobs:[], aisles:["bakery"], guests:[], seats:[], servings:[] };
test("known aisles support inspection, not an assertion that the shelf is empty", () => {
  const options = localDuties(counter,"checkout",["bakery"],{},[],false);
  expect(options).toMatchObject([{verb:"go",params:{to:"bakery"}}]);
  expect(localDuties({...counter, guests:[{at:"checkout"}]},"checkout",["bakery"],{},[],false)).toEqual([]);
  expect(localDuties(counter,"checkout",["bakery"],{},[],true)).toEqual([]);
  expect(localDuties(counter,"bakery",[],{shelf:["restock bread"]},[],false)).toMatchObject([{verb:"use",params:{action:"restock bread"}}]);
});
test("a missing supply is a reason for a job only when the equipment permits that job", () => {
  const post = { ...counter,jobs:[{thing:"desk",action:"pack kit",item:"kit",have:0,seconds:150}] };
  expect(localDuties(post,"",[],{},[],true)).toEqual([]);
  expect(localDuties(post,"",[],{desk:["pack kit"]},[],true)).toMatchObject([{goal:"work/kit",requiresSec:150}]);
});
test("an empty or different pot is not a prepared meal or the drink I want", () => {
  const shelf = { ...counter,servings:[{kind:"meal",item:"plate",portions:0},{kind:"drink",item:"tea",portions:1}] };
  expect(mealAtHand(shelf)).toBeUndefined();
  expect(readyDrink(shelf,"mate")).toBeUndefined();
  expect(readyDrink(shelf,"tea")?.item).toBe("tea");
});

test("a change behind the shop cannot change a choice at the till",async()=>{
  const {createWorld,worldPlace}=await import("./society-world.ts");
  const {personalMemory}=await import("./personal-facts.ts");
  const a={id:"p",name:"Pat",voice:false,home:"flat",body:"llm" as const,rules:"stochastic" as const};
  const shop=worldPlace({id:"shop",name:"Market",kind:"shop",bundles:[{bundle:"grocery-shelf"}]});
  shop.setup.staff.push(a.id);
  const view={places:[shop],minute:550,time:"09:10",tick:0,where:()=>({moving:false,place:"shop"})};
  const w=createWorld({seed:"test",agents:[a],places:[shop],view,wake(){}});
  w.settle(new Map());
  w.of(a.id).spot="checkout";
  const observe=()=>personalMemory(a,"test",true).observe(w,view,undefined);
  const old=observe();
  expect(old.legal.some(o=>o.goal.startsWith("inspect/"))).toBe(true);
  w.of(a.id).spot="produce";
  const shelf=observe();
  expect(shelf.legal.some(o=>o.params.thing==="shelf")).toBe(true);
  for(const section of w.shopFloor(shop)!.sections) for(const item of section.items)item.back=0;
  expect(observe()).toEqual(shelf);
  w.of(a.id).spot="checkout";
  expect(observe()).toEqual(old);
});
