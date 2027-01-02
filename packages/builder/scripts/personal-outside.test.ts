import {expect, test} from "vitest";
import {flat} from "./personal-flat-fixture.ts";
import {personalMemory} from "./personal-facts.ts";
import {worldPlace} from "./society-world.ts";

const thing = "surroundings", stretch = "stretch", watch = "watch the surroundings";
function outdoor(prior = false, imminent = false) {
  const m = flat(imminent ? {day:[{at:540,to:"office"}]} : {}, {}, true, prior ? 33 : undefined);
  const w = m.world, me = w.of("ana");
  const mem = personalMemory(m.agents[0]!, "small", true);
  const menu = () => w.targets("ana").dependent?.["use.action"]?.options[thing] ?? [];
  const choices = () => mem.observe(w,m.view,undefined).legal.filter(o => o.params.thing === thing).map(o => o.goal);
  return {...m, me, menu, choices, start:(action:string) => m.act("ana","use",{thing,action})};
}

test("outdoor actions need a park or doorstep and older recordings have neither new action",async()=>{
  for (const prior of [true,false]) {
    const m = outdoor(prior);
    expect(m.menu()).toEqual([]);
    await m.start(stretch);
    expect(m.world.activeTasks.size).toBe(0);
    Object.assign(m.me,{spot:"outside",outside:true});
    expect(m.menu()).toEqual(prior ? [] : [watch,stretch]);
    expect(m.choices()).toEqual(prior ? [] : [watch,stretch]);
  }
});
test("a park at the start has activities with a duration and time to lose interest",async()=>{
  const m = outdoor(), w = m.world;
  Object.assign(w.placeOf("ana")!, worldPlace({id:"flat",kind:"park",name:"Park"}));
  expect(m.choices()).toContain(watch);
  await m.start(watch);
  const task = w.activeTasks.get("ana")!;
  expect(task.durationSec).toBeGreaterThanOrEqual(90);
  expect(task.durationSec).toBeLessThan(270);
  expect(m.choices()).toEqual([]);
  const end = task.startedSec + task.durationSec;
  expect(m.tasks.advance(end - 1)).toEqual([]);
  m.view.simTimeSec = end;
  expect(m.tasks.advance(end)).toEqual(["ana"]);
  expect(m.choices()).not.toContain(watch);
  m.view.simTimeSec = end + 5000;
  expect(m.choices()).toContain(watch);
});
test("going inside interrupts a stretch and a trip due now takes priority",async()=>{
  const m = outdoor();
  Object.assign(m.me,{spot:"outside",outside:true});
  await m.start(stretch);
  expect(m.world.activeTasks.get("ana")?.action).toBe(stretch);
  await m.act("ana","go",{to:"living room"});
  expect(m.world.record.find(e => e.kind === "task_end")).toMatchObject({status:"interrupted",action:stretch});
  const busy = outdoor(false,true);
  Object.assign(busy.me,{spot:"outside",outside:true});
  expect(busy.menu()).toContain(stretch);
  expect(busy.choices()).toEqual([]);
});
test("someone starting in a park actually chooses a pastime",async()=>{
  const m = outdoor(), w = m.world;
  Object.assign(w.placeOf("ana")!, worldPlace({id:"flat",kind:"park",name:"Park"}));
  await m.pass(300);
  expect(m.refused()).toEqual([]);
  expect(w.record.some(e => e.kind === "used" && e.thing === thing)).toBe(true);
});
