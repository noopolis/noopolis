import { expect,test } from "vitest";
import { localDuties, mealAtHand, readyDrink, type Nearby } from "./personal-surroundings.ts";

const counter: Nearby = { jobs:[], stock:[{section:"bakery",item:"bread",count:3}], guests:[], seats:[], servings:[] };
test("boxes in reserve support inspection, not an assertion that the shelf is empty", () => {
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
