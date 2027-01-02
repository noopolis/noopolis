import {expect, test} from "vitest";
import {flat,tool} from "./personal-flat-fixture.ts";
import {personalMemory} from "./personal-facts.ts";
import {personalChoice} from "./personal-choice.ts";

function reader(near=false) {
  const m=flat({goal:"Read a novel.",items:[tool("paperback book")],ties:[{other:"ben",strength:5,type:"friend"}]}, {}, true);
  m.world.of("ana").spot="living room";
  if (near) m.world.of("ben").spot="living room";
  return m;
}
test("a named plea can interrupt actual reading, with exact time left when returning",async()=>{
  const m=reader();
  await m.act("ana","use",{thing:"book",action:"read for 5 min"});
  const first=m.tasks.current("ana")!;
  expect(first).toMatchObject({durationSec:300});
  await m.pass(12);
  await m.act("ben","say",{text:"Ana, come here, I need help right now!",volume:"shout"});
  await m.pass(80);
  const end=m.world.record.find(e=>e.kind==="task_end" && e.taskId===first.taskId);
  expect(end).toMatchObject({status:"interrupted"});
  expect(m.did("go").map(e=>e.params)).toEqual([{to:"kitchen"},{to:"living room"}]);
  expect(m.world.record.find(e=>e.kind==="used" && e.resumedFrom===first.taskId)).toMatchObject({durationSec:300-end!.tick});
  expect(m.refused()).toEqual([]);
});
test("a local plea can pause work without walking, and a call elsewhere cannot",async()=>{
  const m=reader(true);
  await m.act("ana","use",{thing:"book",action:"read for 5 min"});
  const first=m.tasks.current("ana")!;
  await m.act("ben","say",{text:"Jo, come here and help!"});
  await m.pass(15);
  expect(m.tasks.current("ana")).toBe(first);
  await m.act("ben","say",{text:"Ana, help!"});
  await m.pass(13);
  expect(m.world.record.some(e=>e.kind==="task_end" && e.reason==="paused to listen")).toBe(true);
  expect(m.did("say").at(-1)?.params).toMatchObject({text:"What do you need?"});
});
test("partial hearing cannot supply urgency and a near finish can change a choice",()=>{
  function choose(age:number,band:"clear"|"partial",text:string) {
    const m=reader(),w=m.world,now=w.seconds();
    m.tasks.start({agent:"ana",place:"flat",room:"living room",taskId:"a",prop:"book",action:"read",startedSec:now-age,durationSec:300});
    w.of("ana").heard.push({line:"call",band,called:true,read:false,place:"flat",spot:"kitchen",who:"Ben",speaker:"Ben",minute:540,text,untilSec:now});
    const f=personalMemory(m.agents[0]!,"small",true).observe(w,m.view,undefined);
    return {call:f.call,choice:personalChoice(f,9,{mode:"plain",expression:"personal"}).chosen.option};
  }
  expect(choose(10,"partial","... help!").call).toBeUndefined();
  expect(choose(10,"partial","Ana, ... help!").call?.urgency).toBe("unclear");
  const early=choose(5,"clear","Ana, please come here.");
  const late=choose(297,"clear","Ana, please come here.");
  expect(early.choice.goal).toBe("approach call");
  expect(late.choice.goal).not.toBe("approach call");
  expect(choose(297,"clear","Ana, hurry, I need help!").choice.goal).toBe("approach call");
});
test("an identified tool request from the kitchen can result in practical help",async()=>{
  const m=reader();
  m.world.addItem("ana",tool("pencils"));
  await m.act("ana","use",{thing:"book",action:"read for 5 min"});
  await m.act("ben","say",{text:"Ana, can I have some pencils? I need help right now!",volume:"shout"});
  await m.pass(40);
  expect(m.did("hand").at(0)?.params,JSON.stringify(m.did().map(e=>[e.tick,e.params,e.ok]))).toMatchObject({to:"@ben",item:"pencils"});
  expect(m.refused()).toEqual([]);
});
test("a distant voice cannot use another person's location after they move",()=>{
  function decision(hidden:string) {
    const m=reader(),w=m.world;
    w.of("ben").spot=hidden;
    w.of("ana").heard.push({line:"call",band:"clear",called:true,read:false,place:"flat",originRoom:"kitchen",who:"Ben",speaker:"Ben",
      minute:540,text:"Ana, I need help right now!",untilSec:w.seconds()});
    const f=personalMemory(m.agents[0]!,"small",true).observe(w,m.view,undefined);
    return personalChoice(f,9,{mode:"plain",expression:"personal"}).chosen;
  }
  expect(decision("bedroom").option.params.to).toBe("kitchen");
  expect(decision("bedroom")).toEqual(decision("bathroom"));
});
