import { expect,test } from "vitest";
import { personalMemory } from "./personal-facts.ts";
import { personalChoice } from "./personal-choice.ts";
import { wordings } from "./personal-speech.ts";
import { flat } from "./personal-flat-fixture.ts";
import { initialBag,packed,shiftFood } from "./society-packed.ts";
import { createPantrySystem } from "./society-pantry.ts";
import { homeRoomPropTargets } from "./society-home-rooms.ts";

const body={hunger:.94,hydration:0,fatigue:0,stress:0,arousal:0,valence:0,lastMealMin:0};
test("an appetite gives me a destination even without a kitchen project or sight of food",()=>{
  const {world,view,agents}=flat({}, {},true);
  world.of("ana").spot="bedroom";
  const memory=personalMemory(agents[0]!,"small",true);
  const facts=memory.observe(world,view,body);
  expect(facts.nearby?.servings ?? []).toHaveLength(0);
  expect(personalChoice(facts,1,{mode:"plain",expression:"personal"}).chosen.option).toMatchObject({goal:"eat",params:{to:"kitchen"}});
  world.of("ana").finished=new Map([["eat",world.seconds()-300]]);
  expect(memory.observe(world,view,body).legal.some(o=>o.goal==="eat")).toBe(false);
});
test("a request for food belongs to a parent who actually heard it",async()=>{
  const m=flat({age:40,ties:[{other:"ben",type:"parent of",strength:5}]},{},true);
  const memory=personalMemory(m.agents[0]!,"small",true);
  const child=personalMemory({...m.agents[1]!,age:8,ties:[{other:"ana",type:"parent of",inward:true,strength:5}]},"small",true);
  const ask=child.observe(m.world,m.view,body).legal.find(o=>o.speech?.fact==="something to eat");
  expect(ask?.speech).toBeDefined();
  const text=wordings(ask!.speech!)[0]!;
  expect(text).toBe("Can we eat?");
  expect(memory.observe(m.world,m.view,undefined).meal?.request).toBeUndefined();
  await m.act("ben","say",{text,to:"@"+m.world.handles.get("ana")});
  m.view.simTimeSec=32410;
  m.world.clock(10);
  const f=memory.observe(m.world,m.view,undefined);
  expect(f.meal?.request?.speaker).toBe("ben");
  expect(f.legal.some(o=>o.goal==="meal")).toBe(true);
  expect(f.legal.find(o=>o.goal==="answer")?.speech?.fact).toBe("let me check");
});
test("one finite packed meal at a long post, with time charged only while eating",async()=>{
  const m=flat({home:"office",stationary:true},{},true),w=m.world;
  m.view.where=()=>({place:"office",moving:false});
  initialBag(w,m.agents[0]!,m.view.minute);
  const portions=()=>w.of("ana").items.find(packed)?.count;
  expect(portions()).toBe(3);
  const eat=()=>m.act("ana","use",{thing:"packed lunch",action:"eat"});
  await eat();
  const task=m.tasks.current("ana")!;
  expect(task.durationSec).toBeGreaterThan(300);
  m.view.simTimeSec=32430;
  m.tasks.interrupt("ana","work");
  expect(portions()).toBe(3);
  await eat();
  expect(m.tasks.current("ana")?.durationSec).toBe(task.durationSec-30);
  m.tasks.advance(32400+task.durationSec);
  expect(portions()).toBe(2);
});
test("at home packing requires time and a claim against stock, even before a shift",async()=>{
  const pantry=createPantrySystem({homes:["flat"],seed:"small"});
  const m=flat({day:[{at:558,to:"office"},{at:980,to:"flat"}]},
    {reservePantry:(_,home,action,id)=>pantry.claim(home,action,id)},true);
  const w=m.world,spec=m.agents[0]!;
  w.places.get("office")!.setup.staff.push("ana");
  expect(shiftFood(w,spec,540)?.portions).toBe(1);
  initialBag(w,spec,540);
  expect(w.of("ana").items.some(packed)).toBe(false);
  expect(homeRoomPropTargets("kitchen").fridge).not.toContain("pack lunch");
  await m.act("ana","use",{thing:"fridge",action:"pack lunch"});
  expect(w.of("ana").items.some(packed)).toBe(false);
  const t=m.tasks.current("ana")!;
  expect(t.action).toBe("pack lunch");
  m.tasks.advance(t.startedSec+t.durationSec);
  pantry.settle(t.taskId,true);
  expect(w.of("ana").items.find(packed)?.count).toBe(1);
  expect(shiftFood(w,{...spec,day:[{at:558,to:"office"},{at:600,to:"flat"}]},540)).toBeUndefined();
});
test("an invitation must reach me, be clear and arrive before it affects my appetite",()=>{
  const {world,view,agents}=flat({}, {},true);
  const me=world.of("ana"),memory=personalMemory(agents[0]!,"small",true);
  me.spot="living room";
  const f=()=>memory.observe(world,view,{...body,hunger:.43});
  const end=world.seconds();
  const line={line:"food",minute:view.minute,who:"Ben",read:false,called:true,speaker:"Ben",text:"Food is ready.",place:"flat",band:"clear" as const,untilSec:end+10};
  me.heard.push(line);
  expect(f().meal?.signal).toBeUndefined();
  me.heard.splice(0,1,{...line,band:"partial",untilSec:end});
  expect(f().meal?.signal).toBeUndefined();
  me.heard.splice(0,1,{...line,untilSec:end});
  expect(f().meal?.signal).toBe(true);
  expect(f().legal.some(o=>o.goal==="eat" && o.params.to==="kitchen")).toBe(true);
});

test("living at a post all day is different from visiting a workplace",()=>{
  const {world,view,agents}=flat({home:"office"},{},true);
  view.where=()=>({place:"office",moving:false});
  expect(shiftFood(world,{...agents[0]!,home:"flat"},view.minute)).toBeUndefined();
  initialBag(world,agents[0]!,view.minute);
  expect(world.of("ana").items.find(packed)?.count).toBe(3);
});
test("elapsed time alone is not an appetite",()=>{
  const {world,view,agents}=flat({}, {},true);
  const memory=personalMemory(agents[0]!,"small",true);
  view.minute=660;
  view.simTimeSec=39600;
  world.of("ana").finished=new Map([["eat",world.seconds()-11500]]);
  const f=memory.observe(world,view,{...body,hunger:.48});
  expect(f.meal).toMatchObject({full:false,appetite:false});
  expect(f.legal.some(o=>o.goal==="eat")).toBe(false);
});

test("at a stocked kitchen table only a prepared serving lets me start to eat",()=>{
  const {world,agents,view}=flat({}, {},true);
  const pantry=createPantrySystem({homes:["flat"],seed:"small"});
  world.shelf=()=>pantry.shelf;
  const memory=personalMemory(agents[0]!,"small",true);
  const legal=()=>memory.observe(world,view,body).legal;
  expect(legal().some(o=>o.params.action==="eat")).toBe(false);
  expect(legal().some(o=>o.params.action==="get snack")).toBe(true);
  pantry.claim("flat","get snack","fruit");
  pantry.settle("fruit",true);
  expect(legal().some(o=>o.params.action==="eat")).toBe(true);
});
