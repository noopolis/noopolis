import {expect,test} from "vitest";
import {priorDay,workPhase} from "./personal-history.ts";
import {createInteroceptionSystem} from "./society-interoception.ts";
import {flat,tool} from "./personal-flat-fixture.ts";
import {personalMemory} from "./personal-facts.ts";

const spec=flat({age:40,role:"Teacher",meals:[{kind:"breakfast",start:500,end:530}]}).agents[0]!;
const still=()=>({moving:false});
const awake=()=>false;
test("a recent meal and a person's age affect the starting body without future memories",()=>{
  const body=priorDay(spec,"x",560,false);
  expect(body).toEqual(priorDay(spec,"x",560,false));
  expect(body.lastMealMin).toBeGreaterThanOrEqual(500);
  expect(body.history.woke).toBeLessThan(body.lastMealMin);
  expect(body.hunger).toBeLessThan(priorDay(spec,"x",490,false).hunger);
  expect(body.history.fatigueRate).not.toEqual(priorDay({...spec,age:75},"x",560,false).history.fatigueRate);
  for (let t=0;t<1440;t+=17) {
    const {history:h}=priorDay(spec,"x",t,false);
    expect(Math.max(h.woke,h.lastMealMin,h.lastDrinkMin)).toBeLessThanOrEqual(t);
  }
});
test("the first sample sets the clock once, real meals and drinks change it, old tapes opt out",()=>{
  const system=()=>createInteroceptionSystem({agents:[spec],seed:"x"});
  const b=system(),old=system();
  old.step(560,still,awake);
  expect(old.stateOf(spec.id)?.history).toBeUndefined();
  b.step(560,still,awake,true);
  const a=b.stateOf(spec.id)!;
  b.step(570,still,awake,true);
  const c=b.stateOf(spec.id)!;
  expect(c.hydration-a.hydration).toBeCloseTo(.028*a.history!.thirstRate,8);
  expect(c.hunger-a.hunger).toBeCloseTo(.022*a.history!.hungerRate,8);
  expect(c.fatigue-a.fatigue).toBeCloseTo(.011*a.history!.fatigueRate,8);
  b.noteEat(spec.id);
  b.noteDrink(spec.id);
  expect(b.stateOf(spec.id)).toMatchObject({lastMealMin:570,hydration:0,hunger:0});
  expect(priorDay({...spec,id:"other"},"x",560,false).history.thirstRate).not.toEqual(a.history!.thirstRate);
});
test("past work fits a real session after a meal, with no elapsed time before it begins",()=>{
  const {history}=priorDay(spec,"x",560,false);
  const h={...history,woke:0,lastMealMin:100};
  const work=(at:number)=>workPhase({...h,at},.5,()=>0,1800).elapsed;
  expect(work(104)).toBe(0);
  expect(work(120)).toBe(630);
  expect(work(145)).toBe(0);
});
test("fresh water and a recent breakfast leave the kettle idle and a full stomach",()=>{
  const m=flat({...spec,items:[tool("laptop")]},{},true);
  const memory=personalMemory(spec,"x",true);
  const body={...priorDay(spec,"x",540,false),hydration:.04,stress:0,valence:0,arousal:0};
  const f=memory.observe(m.world,m.view,body);
  expect(f.care?.wantsCup).toBe(false);
  expect(f.meal?.full).toBe(true);
  expect(f.legal.some(o=>o.goal==="drink")).toBe(false);
  expect(memory.observe(m.world,m.view,{...body,hydration:.5}).legal.some(o=>o.goal==="drink")).toBe(true);
});

test("the phase of the current pause comes from my own history, even at a shared wall time",async()=>{
  const {opening}=await import("./personal-opening.ts");
  const m=flat(spec,{},true);
  const memory=personalMemory(spec,"x",true);
  const body={...priorDay(spec,"x",540,false),stress:0,valence:0,arousal:0};
  const f=memory.observe(m.world,m.view,body);
  f.legal=[];
  const pause=opening(f,"same");
  expect(pause.readyAt).toBeGreaterThan(f.now);
  expect(pause.freeSince).toBeLessThanOrEqual(f.now);
  f.care!.history!.lastMealMin-=1;
  expect(opening(f,"same").readyAt).not.toEqual(pause.readyAt);
  expect(opening({...f,missingTool:"pencils",leisure:{free:0,finished:[],bored:false,breakSec:3}},"same").readyAt).toBeLessThanOrEqual(f.now+3);
  expect(opening({...f,due:{goal:"visit",seconds:1}},"same").readyAt).toBe(f.now+1);
});
