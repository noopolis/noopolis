import { expect,test } from "vitest";
import { flat,tool } from "./personal-flat-fixture.ts";
import { personalMemory } from "./personal-facts.ts";
import type { RecordedRules } from "./society-rules.ts";

function reader(rules?: RecordedRules) {
  const m=flat({goal:"Read a book.",items:[tool("paperback book")]},{},true,rules);
  const memory=personalMemory(m.agents[0]!,"small",true);
  m.world.of("ana").spot="living room";
  function at(t:number) {
    m.view.simTimeSec=32400+t;
    m.view.minute=Math.floor((32400+t)/60);
    m.world.clock(t);
    m.tasks.advance(m.world.seconds());
    return memory.observe(m.world,m.view,undefined);
  }
  const read=(t:number)=>at(t).legal.find(o=>o.params.action==="read");
  return {...m,at,read};
}
test("up to version 22 a finished session remains finished for hours unless a new fact arrives",async()=>{
  const {act,read,world,at}=reader(22);
  await act("ana","use",{thing:"book",action:"read for 5 min"});
  expect(read(301)).toBeUndefined();
  expect(read(1200)).toBeUndefined();
  expect(at(1210).leisure?.finished).toContain("read");
  const me=world.of("ana");
  me.heard.push({line:"chapter",speaker:"Ben",called:true,read:false,who:"ben",minute:560,
    text:"Want to read the next chapter?",band:"partial",place:"flat",untilSec:33610});
  expect(read(1220)).toBeUndefined();
  me.heard[0]!.band="clear";
  expect(read(1230)).toBeDefined();
  expect(read(6*3600)).toBeDefined();
});
test("up to version 22 a rest between projects is deliberate, and a session can last longer than a few minutes",()=>{
  const {at,read}=reader(22);
  at(0);
  expect(read(200)!.requiresSec).toBeGreaterThan(600);
  expect(at(220).legal.find(o=>o.verb==="wait")).toMatchObject({params:{for:"a quiet moment"}});
});
test("returning to unfinished work keeps exactly the old time left",async()=>{
  const {act,tasks,read,at}=reader();
  await act("ana","use",{thing:"book",action:"read for 5 min"});
  at(242);
  tasks.interrupt("ana","telephone");
  expect(read(320)).toMatchObject({requiresSec:58,motive:"resume my read"});
});
test("from rule 23 on a pastime is never used up, it only loses appeal for a while",async()=>{
  const {act,read,at}=reader();
  await act("ana","use",{thing:"book",action:"read for 5 min"});
  at(301);
  expect(read(1200)).toBeDefined();
  expect(at(1210).leisure?.finished).not.toContain("read");
});
