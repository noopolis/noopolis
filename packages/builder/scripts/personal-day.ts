import { sections } from "./personal-checkpoint.ts";
import { counter, type CounterInput } from "./personal-counter.ts";
import { outdoorPastime } from "./personal-outside.ts";
import { workBreak } from "./personal-break.ts";
import { errands } from "./personal-errands.ts";
import { sessions } from "./personal-sessions.ts";
import { freeTime } from "./personal-free.ts";
import { personalCare } from "./personal-care.ts";
import { meals } from "./personal-meals.ts";
import { encounters } from "./personal-encounters.ts";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import type { HabitProfile } from "./society-sleep.ts";
import type { World } from "./society-world.ts";
import type { BodyBudget } from "./society-interoception.ts";
import type { LifePull, Nearby, Needs, Option, PersonalFacts, Persona } from "./personal-types.ts";

interface DayInput {
  world:World;
  view:WorldView;
  menu:ReturnType<World["targets"]>;
  legal:Option[];
  add:(o:Option)=>void;
  canGive:(item:string,to:string)=>boolean;
  needs:Needs;
  body:BodyBudget|undefined;
  inEarshot:PersonalFacts["inEarshot"];
  departing:boolean;
  awaited:boolean;
  worried:boolean;
  plate:boolean;
  smell:boolean;
  cook:boolean;
  due:PersonalFacts["due"];
  initial:boolean;
  /** A rest that the own record asks for. */
  wish?:LifePull|undefined;
  seats?:Nearby["seats"]|undefined;
  /** What I heard ordered and saw paid at a counter. */
  heard?:CounterInput["heard"]|undefined;
  /** Is this pastime one of mine, with what it needs? */
  likes:(goal:string)=>boolean;
}

export function personalDay(spec:AgentMindSpec,p:Persona,habits:HabitProfile,draw:(name:string)=>number,exact=true) {
  const pause=workBreak(spec.id,p), desk=counter(spec,p.habit,draw);
  const purchases=errands(spec,p.habit,draw), pastimes=sessions(spec,p,draw);
  const careRoutine=personalCare(spec,habits,draw), dining=meals(spec,draw), history=encounters(spec.id), free=freeTime(spec,p,draw,exact);
  function options({world,view,menu,legal,add,canGive,needs,body,inEarshot,departing,awaited,worried,plate,smell,cook,due,initial,wish,seats,likes,heard}:DayInput) {
    const {rules}=world.changes;
    const meal=rules>=12 && dining.options(world,view,menu,legal,add,needs.hunger,inEarshot,departing,plate,smell,cook,body?.history);
    const care=rules>=13 && careRoutine.options(world,view,menu,legal,add,needs,body,departing,wish);
    const leisure=rules>=14 && pastimes.update(world,legal,menu.fields["go.to"] ?? [],due,initial,body?.history,world.changes.free ? free : undefined);
    const had=world.changes.free && free.options({world,needs,near:inEarshot,seats,exits:menu.fields["go.to"] ?? [],due:due?.seconds,departing,awaited,worried,likes,legal,add});
    const errand=rules>=15 && purchases.options(world,view,menu,legal,add,due,canGive,meal || undefined,needs.hunger);
    if (world.changes.outdoors && !departing && !errand && !legal.some(o => o.drive === "duty" || o.basis || o.verb === "hand"))
      outdoorPastime(world,spec.id,p,menu,due,add);
    if (rules>=17 && care) pause.options(world,menu,care,inEarshot,legal,add,departing);
    const order=world.changes.counter ? desk.options({world,view,menu,legal,add,hunger:needs.hunger,thirst:care ? care.thirst : body?.hydration ?? 0,full:!!meal && meal.full,due,departing,heard:heard ?? []}) : undefined;
    const skipped=rules>=16 ? history.filter(world,legal) : [];
    return {...(errand && {errand}),...(leisure && {leisure:{...leisure,...(had && {had})}}),...(care && {care}),...(meal && {meal}),...(skipped.length && {skipped}),...(order && {order})};
  }
  function remember(w:World,o:Option,now:number) {
    if (w.changes.rules>=16) history.remember(w,o);
    pause.remember(o,now);
    purchases.remember(o,now);
    pastimes.remember(o);
    if (w.changes.free) free.remember(o,now,w.activeTasks.has(spec.id));
    careRoutine.remember(o,now);
    dining.remember(o,now);
    if (w.changes.counter) desk.remember(o,now);
  }
  return {options,remember,history,clock:sections({pause:pause.clock,errands:purchases.clock,care:careRoutine.clock,dining:dining.clock,history:history.clock,free:free.clock,pastimes:pastimes.clock,desk:desk.clock}),stirs:free.stirs,waits:desk.open,failed:(o:Option)=>{purchases.failed(o);desk.failed(o);},recover:pastimes.recover};
}
