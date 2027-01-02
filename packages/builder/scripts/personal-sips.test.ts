import {expect,test} from "vitest";
import {sipGap} from "./personal-sips.ts";
import {reachCup} from "./society-cup.ts";
const cup={place:"a",zone:"kitchen",label:"cup of tea",at:18,total:5,left:4,id:"c"};
const read={agent:"me",action:"read",prop:"book",taskId:"a",place:"a",room:"kitchen",durationSec:300,startedSec:0};
test("the next sip depends on work, remaining liquid and personal attention, never a tick counter",()=>{
  const gaps=Array.from({length:4},(_,i)=>sipGap("me",{...cup,left:i+1},read,.8));
  expect(new Set(gaps).size).toBeGreaterThan(2);
  expect(gaps[3]).toBe(sipGap("me",cup,read,.8));
  expect(gaps[3]).toBeGreaterThan(sipGap("me",cup,undefined,.8));
  expect(gaps[3]).toBeGreaterThan(sipGap("me",cup,read,.1));
  expect(reachCup(cup,"a","kitchen",read)).toBe(true);
  expect(reachCup({...cup,left:0},"a","kitchen",read)).toBe(false);
  expect(reachCup(cup,"a","bedroom",read)).toBe(false);
});
