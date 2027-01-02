import { societyFixture } from "./personal-life-fixture.ts";
import { expect, test } from "vitest";
import { collectMorning, restoreMorning, sealMorning, settleMorning } from "./personal-morning.ts";
import { checkpoint } from "./personal-checkpoint.ts";
import { setup } from "./society-autonomy-fixture.ts";
import { loadFood, saveFood } from "./society-made-morning.ts";
import { createPantrySystem } from "./society-pantry.ts";
import { advanceKettles } from "./society-kettle.ts";
import { advancePans, tendPan } from "./society-pan.ts";
import { seats } from "./society-servings.ts";
import { createTasks, observeTaskEnd } from "./society-tasks.ts";
import type { HomeTask } from "./society-task-state.ts";

const noop=()=>undefined;
function home(minute:number) {
  const pantry=createPantrySystem({homes:["flat"],seed:"morning",seconds:()=>minute*60});
  const {world:w,clock,view}=setup(undefined,()=>pantry.shelf);
  clock.minute=minute;
  view.simTimeSec=minute*60;
  const clocks=new Map(["lucia","diego","alma"].map(id=>[id,checkpoint({},()=>({}),noop)] as const));
  return {w,pantry,clocks};
}
const task=(action:string,prop:string,id="lucia"):HomeTask=>({agent:id,place:"flat",room:"kitchen",action,prop,taskId:"t-"+id,startedSec:28770,durationSec:90});
function cut(prior:ReturnType<typeof home>) {
  const {w,pantry,clocks}=home(480);
  const key={format:"morning-1" as const,seed:"morning",startMinute:480,scene:"flat",input:"test",rule:56};
  const people=collectMorning(prior.w,prior.clocks,noop,noop);
  const saved=JSON.parse(JSON.stringify(sealMorning(key,people,[],saveFood(prior.w,prior.pantry))));
  loadFood(w,pantry,saved.food,480);
  settleMorning(w,saved,noop,noop);
  restoreMorning(w,clocks,saved,noop,noop);
  return {w,pantry};
}
test.each([["get snack","fridge"],["heat food","stove"],["cook","stove"],["pack lunch","fridge"],["make tea","kettle"]] as const)(
  "a %s claim settles once with the same ingredient on both sides of the cut",(action,prop)=>{
    const a=home(479), t=task(action,prop);
    a.w.of("lucia").spot="kitchen";
    a.w.activeTasks.set("lucia",t);
    a.pantry.restock("flat",["tea","fruit","bread","pasta"]);
    expect(a.pantry.reserve("flat",action,t.taskId)).toBeUndefined();
    const b=cut(a);
    expect(b.w.activeTasks.get("lucia")?.action).toBe(action);
    expect(b.pantry.contents("flat")).toEqual(a.pantry.contents("flat"));
    a.pantry.settle(t.taskId,true);
    const observer=observeTaskEnd(b.w,noop,noop,noop,b.pantry.settle,()=>"");
    createTasks(b.w,observer).advance(28860);
    expect(b.pantry.stockOf("flat")).toEqual(a.pantry.stockOf("flat"));
    expect(b.pantry.shelf.available("flat")).toEqual(a.pantry.shelf.available("flat"));
    const end=b.pantry.contents("flat");
    b.pantry.settle("before/"+t.taskId,true);
    expect(b.pantry.contents("flat")).toBe(end);
  });
test("an unattended kettle clicks once and a pan can still be tended or spoil exactly once",()=>{
  const a=home(479), kettle=task("make tea","kettle"), pan=task("cook","stove","diego");
  a.w.kitchen.heating.set("flat",kettle);
  a.w.kitchen.pans.set("flat",{task:pan,left:28790,due:28860,spill:28905,mess:false,noticed:new Map([["lucia","faint"]])});
  a.pantry.restock("flat",["pasta"]);
  expect(a.pantry.reserve("flat","cook",pan.taskId)).toBeUndefined();
  const b=cut(a), c=cut(a);
  advanceKettles(b.w,28859);
  expect(b.w.kitchen.heating.size).toBe(1);
  advanceKettles(b.w,28860);
  advanceKettles(b.w,28861);
  expect(b.w.record.filter(e=>e.kind==="kettle-click")).toHaveLength(1);
  expect(b.w.kitchen.pans.get("flat")?.noticed.get("lucia")).toBe("faint");
  const taken=tendPan(b.w,"flat","lucia")!;
  expect(taken.durationSec).toBe(60);
  b.pantry.settle(taken.pantryTaskId,true);
  advancePans(c.w,28906);
  advancePans(c.w,28907);
  expect(c.w.record.filter(e=>e.kind==="pan-mess")).toHaveLength(1);
  expect(c.pantry.stockOf("flat")).toEqual(b.pantry.stockOf("flat"));
  expect(c.pantry.shelf.available("flat")).toHaveLength(0);
  expect(b.pantry.shelf.available("flat")).toHaveLength(1);
});
test("a real refusal and the wait for that bathroom door survive together",()=>{
  const a=home(479);
  a.w.of("diego").spot="bathroom";
  a.w.of("lucia").spot="kitchen";
  expect(a.w.bathroomRefusal("lucia")).toContain("shut");
  a.w.of("lucia").waitingFor="bathroom";
  const b=cut(a);
  expect(b.w.bathroomTaken("lucia")).toBe(true);
  b.w.of("diego").spot="bedroom";
  b.w.settle(new Map([...b.w.state].map(([id])=>[id,b.w.placeOf(id)?.id])));
  expect(b.w.of("lucia").notes).toContain("You heard the bathroom door open.");
});
test("two people already seated at one table keep their separate work and end times",()=>{
  const a=home(479);
  for(const id of ["lucia","diego","alma"]) a.w.of(id).spot="kitchen";
  for(const id of ["lucia","diego"]) {
    a.w.of(id).sitting=true;
    a.w.activeTasks.set(id,{...task("eat","table",id),durationSec:id==="lucia"?90:150});
  }
  const b=cut(a);
  expect(seats(b.w,"alma")).toEqual(seats(a.w,"alma"));
  expect(b.w.activeTasks.size).toBe(2);
  const tasks=createTasks(b.w);
  tasks.advance(28860);
  expect([...b.w.activeTasks.keys()]).toEqual(["diego"]);
  tasks.advance(28920);
  expect(b.w.activeTasks.size).toBe(0);
});

test("someone halfway through helping another person remembers whose presence matters",()=>{
  const make=()=>societyFixture("Cheer up Sam.");
  const a=make(), b=make();
  const choice=a.own().find(o=>o.session?.with==="Sam")!;
  a.memory.remember(a.w,a.view,choice,a.w.seconds(),undefined,true,60);
  a.w.activeTasks.set("Alex",{...task(choice.session!.action,"table","Alex"),open:true,startedSec:a.w.seconds()-30});
  const clocks=new Map([["Alex",a.memory.clock]]);
  const people=collectMorning(a.w,clocks,noop,noop);
  const key={format:"morning-1" as const,seed:"life",startMinute:560,scene:"flat",input:"test",rule:56};
  const morning=JSON.parse(JSON.stringify(sealMorning(key,people)));
  restoreMorning(b.w,new Map([["Alex",b.memory.clock]]),morning,noop,noop);
  const active=b.w.activeTasks.get("Alex");
  expect(active?.action).toBe(choice.session!.action);
  expect(b.memory.own!.left(active,["Sam"])).toBe(false);
  expect(b.memory.own!.left(active,[])).toBe(true);
});

test("abandoning a preparation frees its ingredient without producing a plate",()=>{
  const a=home(479), t=task("get snack","fridge");
  a.w.of("lucia").spot="bedroom";
  a.w.activeTasks.set("lucia",t);
  a.pantry.restock("flat",["fruit"]);
  const free=a.pantry.contents("flat");
  expect(a.pantry.reserve("flat",t.action,t.taskId)).toBeUndefined();
  const b=cut(a);
  expect(b.w.activeTasks.has("lucia")).toBe(false);
  expect(b.pantry.contents("flat")).toBe(free);
  expect(b.pantry.shelf.available("flat")).toHaveLength(0);
});
