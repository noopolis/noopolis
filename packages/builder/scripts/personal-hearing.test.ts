import {expect, test} from "vitest";
import {alreadyAsked,hearing,seenReply} from "./personal-hearing.ts";
import type {AgentState,HeardLine} from "./society-world-types.ts";
import type {Speech} from "./personal-choice.ts";
const line:HeardLine={line:"q",text:"Can I watch for a bit?",called:false,read:false,band:"clear",who:"Jo",speaker:"Jo",toward:{id:"kid",name:"Kai"},place:"park",minute:1,startedSec:9,untilSec:11};
const ask:Speech={act:"ask",topic:"work",listener:"kid",expression:{subject:{kind:"drawing",key:"art",source:"activity"}}};
const me=(l:HeardLine)=>({heard:[l]} as AgentState);
test("clear completed words about the same listener remove the wish to ask",()=>{
  expect(alreadyAsked(me(line),ask,11)).toBe(true);
  expect(alreadyAsked(me(line),ask,10)).toBe(false);
  expect(alreadyAsked(me(line),ask,80)).toBe(false);
  expect(alreadyAsked(me({...line,band:"gist"}),ask,11)).toBe(false);
  expect(alreadyAsked(me(line),{...ask,listener:"someoneElse"},11)).toBe(false);
  expect(alreadyAsked(me(line),{...ask,topic:"food",expression:{}},11)).toBe(false);
});
test("a witnessed reply helps an observer only with the question they heard",()=>{
  const m=me(line);
  expect(seenReply(m,"kid",9,15,ask)).toBeFalsy();
  m.witnessedNods=[{from:"kid",toName:"Jo",at:14}];
  expect(seenReply(m,"kid",9,15,ask)).toBe(true);
  expect(seenReply(m,"kid",9,15,{...ask,topic:"food",expression:{}})).toBeFalsy();
  const h=hearing();
  h.remember({verb:"use",goal:"acknowledge",params:{action:"nod"},drive:"company",finish:true},14,line.text);
  expect(h.acknowledged({...line,text:"Mind if I watch?"},15)).toBe(true);
  expect(h.acknowledged({...line,text:"Mind if I watch?",startedSec:18},20)).toBe(false);
});
test("a question about hunger is not evidence that the speaker is hungry",()=>{
  const h=hearing(), near=[{id:"Jo",familiar:true,greeted:true,warmth:.8}];
  const check=(l:HeardLine)=>h.meal(me(l),near,id=>id,18);
  expect(check({...line,text:"Hungry?"})).toBeUndefined();
  expect(check({...line,text:"I'm hungry.",band:"partial"})).toBeUndefined();
  expect(check({...line,text:"I'm hungry."})).toMatchObject({speaker:"Jo",source:"q"});
});
