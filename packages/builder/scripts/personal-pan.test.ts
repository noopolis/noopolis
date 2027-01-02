import {expect, test} from "vitest";
import {setup} from "./society-autonomy-fixture.ts";
import {createTasks,observeTaskEnd} from "./society-tasks.ts";
import {createPantrySystem} from "./society-pantry.ts";
import {useThing} from "./society-use.ts";
import {personalMemory} from "./personal-facts.ts";
import {personalChoice} from "./personal-choice.ts";
import {flat,tool} from "./personal-flat-fixture.ts";

function kitchen() {
  const {world:w,view,agents}=setup();
  const pantry=createPantrySystem({homes:["flat"],seed:"test",log:(kind,fields)=>w.log(kind,fields)});
  const tasks=createTasks(w,observeTaskEnd(w,()=>{},()=>{},()=>{},pantry.settle,()=>""));
  function time(t:number) {
    view.tick=view.simTimeSec=t;
    view.simSecondsPerTick=1;
    w.clock(t);
    tasks.advance(t);
  }
  time(0);
  w.of("lucia").spot="kitchen";
  w.of("diego").spot="living room";
  w.of("alma").spot="bedroom";
  const use=(id:string,action:string)=>useThing(w,id,"stove",action,()=>{},{
    checkHomeAction:tasks.occupied,reservePantry:(_,home,a,task,n)=>pantry.claim(home,a,task,n),
    onHomeAction:t=>tasks.start({...t,startedSec:w.seconds()}),
  });
  const held=()=>w.record.filter(e=>e.kind==="pantry-consumed");
  const ready=()=>w.record.filter(e=>e.kind==="pantry-prepared");
  function leave() {
    time(30);
    w.of("lucia").spot="living room";
    time(31);
  }
  function decide(id:string) {
    const f=personalMemory(agents.find(a=>a.id===id)!,"test",true).observe(w,view,undefined);
    return {f,o:personalChoice(f,17,{mode:"plain",expression:"personal"}).chosen.option};
  }
  expect(use("lucia","cook")).toContain("180s");
  return {w,time,use,held,ready,tasks,leave,decide};
}
test("a pan attended to the end or work stopped in place cannot manufacture a spill",()=>{
  for (const stop of [false,true]) {
    const m=kitchen();
    m.time(30);
    if (stop) m.tasks.interrupt("lucia","typing a text");
    m.time(400);
    expect(m.w.record.some(e=>e.kind.startsWith("pan-") || e.kind==="smell")).toBe(false);
    expect(m.ready().length).toBe(stop?0:1);
    expect(m.w.targets("lucia").dependent?.["use.action"]?.options.stove).not.toContain("wipe stove");
  }
});
test("a completed walk cannot count as leaving a pan behind",()=>{
  const m=kitchen();
  m.w.roomWalks.set("lucia",-20);
  m.time(30);
  m.tasks.interrupt("lucia","moved spot");
  m.time(400);
  expect(m.w.record.some(e=>e.kind.startsWith("pan-") || e.kind==="smell")).toBe(false);
  expect(m.w.record.filter(e=>e.kind==="task-change").map(e=>e.status)).toEqual(["dropped"]);
});
test("smell reaches the open room first, then the closed room and never the shop",()=>{
  const m=kitchen();
  m.leave();
  m.time(50);
  expect(m.w.kitchen.scents.size).toBe(0);
  expect(m.decide("diego").f.stove).toBeUndefined();
  m.time(55);
  expect(m.w.kitchen.scents.get("diego")?.strength).toBe("faint");
  expect(m.w.kitchen.scents.has("alma")).toBe(false);
  m.time(95);
  expect(m.decide("diego").f.stove).toMatchObject({smell:"strong"});
  expect(m.w.kitchen.scents.get("alma")?.strength).toBe("faint");
  expect(m.w.kitchen.scents.has("nico")).toBe(false);
  expect(m.w.propContext("diego").pan).toBeUndefined();
  expect(m.w.targets("diego").dependent?.["use.action"]?.options.stove).toBeUndefined();
});
test("another person can tend the hot pan with one original claim, using remaining heat time",()=>{
  const m=kitchen();
  m.leave();
  m.time(100);
  expect(m.held()).toHaveLength(0);
  expect(m.decide("diego").o.params.to).toBe("kitchen");
  m.w.of("diego").spot="kitchen";
  expect(m.decide("diego").o.params).toMatchObject({thing:"stove",action:"tend pan"});
  expect(m.use("diego","tend pan")).toContain("80s");
  expect(m.tasks.current("diego")?.durationSec).toBe(80);
  m.time(180);
  m.time(400);
  expect(m.held()).toHaveLength(1);
  expect(m.ready()).toHaveLength(1);
  expect(m.ready()[0]?.taskId).toBe(m.held()[0]?.taskId);
  expect(m.w.record.some(e=>e.kind==="pan-mess")).toBe(false);
});
test("a ruined portion is lost once, and only a completed wipe clears the visible mess",()=>{
  const m=kitchen();
  m.leave();
  m.time(224);
  expect(m.held()).toHaveLength(0);
  m.time(225);
  m.time(300);
  expect(m.held()).toHaveLength(1);
  expect(m.ready()).toHaveLength(0);
  expect(m.w.record.filter(e=>e.kind==="pan-mess")).toHaveLength(1);
  expect(m.decide("diego").f.stove?.visible).toBeUndefined();
  m.w.of("diego").spot="kitchen";
  expect(m.w.targets("diego").dependent?.["use.action"]?.options.stove).toEqual(["wipe stove"]);
  expect(m.decide("diego").o.params.action).toBe("wipe stove");
  expect(m.use("diego","wipe stove")).toContain("40s");
  m.time(315);
  m.tasks.interrupt("diego","stopped");
  expect(m.w.kitchen.pans.get("flat")?.mess).toBe(true);
  m.use("diego","wipe stove");
  m.time(355);
  expect(m.w.kitchen.pans.size).toBe(0);
  expect(m.w.record.filter(e=>e.kind==="pan-clean")).toHaveLength(1);
  expect(m.w.targets("diego").dependent?.["use.action"]?.options.stove).not.toContain("wipe stove");
});
test("a real call and walk can separate a cook from the burner without any injected pan event",async()=>{
  const m=flat({age:31,knows:["ben"],items:[tool("paperback book")]},{},true);
  m.world.of("ben").spot="living room";
  await m.act("ana","use",{thing:"stove",action:"cook"});
  await m.pass(12);
  await m.act("ben","say",{text:"Ana, come here! Help!",volume:"shout"});
  await m.pass(20);
  expect(m.world.record.some(e=>e.kind==="pan-left")).toBe(true);
  expect(m.world.zoneOf("ana")).toBe("living room");
  await m.pass(210);
  expect(m.world.record.some(e=>e.kind==="smell" && e.agent==="ana")).toBe(true);
  expect(m.world.record.some(e=>e.kind==="used" && e.action==="tend pan")).toBe(true);
  expect(m.world.record.some(e=>e.kind==="pan-mess")).toBe(false);
});
