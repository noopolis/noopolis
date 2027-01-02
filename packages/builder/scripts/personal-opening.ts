import { hash } from "./society-bodies.ts";
import type { PersonalFacts } from "./personal-types.ts";

/** At the first instant only, existing work needs its actual tools and place.
 * Otherwise sample a moment in the person's own pause between activities. */
export function opening(f:PersonalFacts, key:string) {
  const ongoing=f.legal.filter(o=>o.verb==="use" && o.session?.elapsedSec && o.session.durationSec>0
    && (o.motive || f.projects?.includes(o.goal) || o.goal==="rest" && f.needs.tiredness>.45));
  if (ongoing.length) return {ongoing};
  const draw=(s:string)=>hash(key+"/opening/"+s)/4294967296;
  const pressure=Math.max(f.needs.hunger,f.care?.bladder ?? 0,f.care?.thirst ?? 0);
  const past=f.care?.history;
  // Sample the current interval between glances. A meeting, someone calling
  // or a new sound can end it. No time is added once an act has been chosen.
  const span=past ? (120+240*draw("pause"))/past.fatigueRate : 50+150*draw("pause");
  const pause=Math.round(span*(1.15-.4*f.persona.diligence)*(1.2-.7*pressure));
  const elapsed=past ? (60*(past.at-Math.max(past.woke,past.lastMealMin)))%pause : Math.floor(pause*draw("free"));
  // If my project lacks a tool, my usual break is time to look for it.
  const glance=f.missingTool ? f.leisure?.breakSec ?? Infinity : Infinity;
  const remaining=Math.max(1,Math.min(pause-elapsed,glance,f.due ? Math.max(1,f.due.seconds) : Infinity));
  return {freeSince:f.now-elapsed,readyAt:f.now+remaining,pressure};
}
