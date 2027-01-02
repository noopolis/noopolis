import {expect,test} from "vitest";
import {flat} from "./personal-flat-fixture.ts";
import {encounters} from "./personal-encounters.ts";
import {personalMemory} from "./personal-facts.ts";
import type {Option,Speech} from "./personal-types.ts";

const mood={hunger:.3,tiredness:.8,company:.7,comfort:.3,duty:.1,curiosity:.6};
const say=(speech:Speech):Option=>({verb:"say",params:{to:"@"+speech.listener},goal:speech.act,drive:"company",finish:true,speech});
const tired=say({listener:"ben",act:"tell",topic:"wellbeing",fact:"I'm tired"});
const ask=say({listener:"ben",act:"ask",topic:"wellbeing"});
test("leaving the room does not erase the greeting, a new day can",()=>{
  const {world:w,view,agents}=flat({ties:[{other:"ben",strength:5,type:"friend"}]},{},true);
  const m=personalMemory(agents[0]!,"small",true);
  m.remember(w,view,say({listener:"ben",act:"greet",topic:"hello"}),w.seconds(),undefined,false,120);
  view.simTimeSec=42000;
  m.focus!.notice(41800,[],[],w.nameOf);
  m.focus!.notice(42000,["ben"],[],w.nameOf);
  expect(m.observe(w,view,undefined).inEarshot[0]?.greeted).toBe(true);
  view.day=1;
  expect(m.observe(w,view,undefined).inEarshot[0]?.greeted).toBe(false);
});
test("the state I told one listener stays old until the state changes",()=>{
  const {world:w}=flat({}, {},true);
  const h=encounters("ana");
  h.remember(w,tired);
  const legal=[tired,say({...tired.speech!,listener:"jon"})];
  h.listen(w,mood);
  h.filter(w,legal);
  expect(legal.map(o=>o.speech!.listener)).toEqual(["jon"]);
  h.listen(w,{...mood,tiredness:.2});
  h.listen(w,mood);
  expect(h.filter(w,[tired])).toEqual([]);
});
test("an unfinished or masked report teaches me nothing and fresh questions still deserve answers",()=>{
  const {world:w}=flat({}, {},true),h=encounters("ana");
  const line={line:"l",who:"Ben",minute:540,read:false,called:true,place:"flat",speaker:"Ben",
    text:"I'm tired.",untilSec:w.seconds(),band:"clear" as const};
  const heard=w.of("ana").heard;
  heard.push({...line,band:"partial"},{...line,untilSec:w.seconds()+3});
  h.listen(w,mood);
  expect(h.heard("ben")).toBeUndefined();
  heard.push(line);
  h.listen(w,mood);
  expect(h.heard("ben")).toBe("l");
  const answer=say({...tired.speech!,act:"answer",source:"new"});
  const legal=[ask,answer];
  h.filter(w,legal);
  expect(legal).toEqual([answer]);
  heard.push({...line,line:"m",text:"I feel better."});
  h.listen(w,mood);
  expect(h.heard("ben")).toBeUndefined();
});
