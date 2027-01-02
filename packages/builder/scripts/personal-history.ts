import { hash, type AgentMindSpec } from "./society-bodies.ts";
import { deriveHabitProfile } from "./society-sleep.ts";

// Estimates only. These set a starting condition, never a food transfer, a
// completed action or a witnessed event. Times are minutes on the body clock.
export function priorDay(spec:AgentMindSpec,seed:string,at:number,asleep:boolean) {
  const habits=deriveHabitProfile(spec,seed), day=at-at%1440;
  const draw=(name:string)=>hash(seed+"/"+spec.id+"/prior/"+name)/4294967296;
  const age=spec.age ?? 35, young=age<14, older=age>=65;
  const wake=day+Math.min(habits.alarmMin ?? Infinity,
    Math.round(habits.wakeStartMin+(habits.wakeEndMin-habits.wakeStartMin)*draw("wake")));
  const bed=day+habits.bedtimeMin-(habits.bedtimeMin>720?1440:0);
  const overnight=at>=bed && at<wake && (asleep || at-bed>180);
  const woke=overnight ? at : wake>at ? wake-1440 : wake;
  const slept=overnight ? at-bed : wake-bed;
  const debt=Math.max(0,habits.targetCycles*90-slept);
  const hungerRate=(young?1.12:1)*(.78+.44*draw("appetite"));
  const thirstRate=(older?1.08:1)*(.75+.5*draw("thirst"));
  const fatigueRate=(young || older?1.1:1)*(.8+.4*draw("energy"));
  const breakfast=spec.meals?.find(m=>m.kind==="breakfast")?.start
    ?? wake-day+Math.round(10+draw("breakfast")*(young ? 55 : 145));
  const dinner=spec.meals?.find(m=>m.kind==="dinner")?.start ?? 1200;
  const usual=[Math.max(wake-day+5,breakfast),Math.round((breakfast+dinner)/2)-35,dinner];
  const meals=usual.map((m,i)=>day+m+Math.round(30*draw("meal/"+i)));
  const lastMealMin=Math.max(...meals.map(t=>t<=at?t:t-1440));
  const lastWater=Math.max(lastMealMin,woke+Math.round(5+35*draw("water")));
  const lastDrinkMin=lastWater<=at ? lastWater : lastMealMin;
  const deficit=(last:number,rate:number,up:number,down:number)=>{
    const sleep=Math.min(Math.max(0,woke-last),slept);
    return Math.min(1,rate*((at-last-sleep)*up+sleep*down));
  };
  const history={at,woke,slept,lastMealMin,lastDrinkMin,hungerRate,thirstRate,fatigueRate};
  return {history,lastMealMin,hunger:deficit(lastMealMin,hungerRate,.0022,.0007),
    hydration:deficit(lastDrinkMin,thirstRate,.0028,.0009),
    fatigue:Math.min(1,.04+debt/600+(at-woke)*.0011*fatigueRate)};
}
export type PriorDay=ReturnType<typeof priorDay>["history"];

// A work session can already be in progress only between its own start and
// finish. Time since waking and the latest meal bound the uninterrupted span.
export function workPhase(h:PriorDay,diligence:number,draw:(name:string)=>number,spanSec:number) {
  const available=60*(h.at-Math.max(h.woke,h.lastMealMin));
  const settle=Math.round((10+85*draw("settling"))*60*(1.15-.4*diligence));
  const interval=spanSec+Math.round((45+75*draw("between projects"))*60);
  const elapsed=available<settle ? available-settle : (available-settle)%interval;
  return {elapsed:elapsed>0 && elapsed<spanSec ? elapsed : 0,
    until:elapsed<0 ? -elapsed : elapsed>=spanSec ? interval-elapsed : 0};
}
