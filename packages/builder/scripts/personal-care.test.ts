import { expect,test } from "vitest";
import { flat } from "./personal-flat-fixture.ts";
import { personalMemory } from "./personal-facts.ts";
import { homeRoomPropTargets } from "./society-home-rooms.ts";
import { deriveHabitProfile } from "./society-sleep.ts";

const body={hunger:.25,hydration:.9,fatigue:.1,stress:.1,arousal:0,valence:0,lastMealMin:0};
function home() {
  const m=flat({}, {},true),w=m.world,me=w.of("ana");
  const memory=personalMemory(m.agents[0]!,"small",true);
  const observe=(b=body)=>memory.observe(w,m.view,b);
  function time(t:number) {
    m.view.simTimeSec=32400+t;
    m.view.minute=Math.floor(m.view.simTimeSec/60)%1440;
    w.clock(t);
    m.tasks.advance(w.seconds());
  }
  return {...m,me,time,observe};
}
test("a drink is distinct from washing, and the tap is in the kitchen",async()=>{
  const {me,observe,act,time,tasks,world}=home();
  me.spot="bathroom";
  await act("ana","use",{thing:"sink",action:"wash hands"});
  time(35);
  const f=observe();
  expect(f.care).toMatchObject({thirst:.9});
  expect(f.care!.hygiene).toBeLessThan(.01);
  expect(f.legal.some(o=>o.goal==="wash")).toBe(false);
  expect(f.legal.some(o=>o.goal==="water" && o.params.to==="kitchen")).toBe(true);
  expect(world.targets("ana").dependent?.["use.action"]?.options.tap).toBeUndefined();
  me.spot="kitchen";
  await act("ana","use",{thing:"tap",action:"drink water"});
  expect(tasks.current("ana")?.durationSec).toBe(22);
  time(57);
  expect(me.finished?.has("drink water")).toBe(true);
  expect(observe({...body,hydration:.2}).legal.some(o=>o.goal==="water")).toBe(false);
});
test("a bathroom trip alone cannot relieve pressure and only a finished visit prompts hand washing",async()=>{
  const {me,observe,act,time,tasks}=home();
  observe();
  time(5*3600);
  expect(observe().legal.some(o=>o.goal==="toilet" && o.params.to==="bathroom")).toBe(true);
  me.spot="bathroom";
  expect(observe().care!.bladder).toBe(1);
  const use=()=>act("ana","use",{thing:"toilet",action:"use toilet"});
  await use();
  time(18010);
  tasks.interrupt("ana","a call");
  expect(observe().care!.bladder).toBe(1);
  await use();
  time(18130);
  const f=observe();
  expect(f.care!.bladder).toBeLessThan(.05);
  expect(f.legal.some(o=>o.params.action==="wash hands")).toBe(true);
  expect(homeRoomPropTargets("bathroom").toilet).toBeUndefined();
});
test("a break relieves the desire for another break without resetting hours awake",async()=>{
  const {me,observe,act,time,tasks}=home();
  const tired={...body,hydration:.2,fatigue:.88};
  observe();
  time(5*3600);
  me.spot="living room";
  expect(observe(tired).legal.some(o=>o.goal==="rest")).toBe(true);
  await act("ana","use",{thing:"sofa",action:"rest"});
  time(18000+tasks.current("ana")!.durationSec);
  const f=observe(tired);
  expect(f.legal.some(o=>o.goal==="rest")).toBe(false);
  expect(f.needs.tiredness).toBeGreaterThan(.8);
  expect(f.care?.sleepy).toBe(false);
});
test("my usual hours and sleep pressure matter together",()=>{
  const {agents,view,observe}=home();
  view.minute=deriveHabitProfile(agents[0]!,"small").bedtimeMin;
  expect(observe().care?.sleepy).toBe(false);
  expect(observe({...body,fatigue:.91}).care?.sleepy).toBe(true);
});
