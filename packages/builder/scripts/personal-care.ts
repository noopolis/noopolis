import { checkpoint } from "./personal-checkpoint.ts";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import type { HabitProfile } from "./society-sleep.ts";
import type { World } from "./society-world.ts";
import type { BodyBudget } from "./society-interoception.ts";
import type { LifePull, Needs, Option, PersonalFacts } from "./personal-types.ts";

const capped=(n:number)=>Math.min(1,Math.max(0,n));
const nightDistance=(minute:number,bed:number)=>(minute+2160-bed)%1440-720;
const hour=3600;

/** Separate clocks. A closed door, a walk and an unfinished wash give no relief. */
export function personalCare(spec:AgentMindSpec, profile:HabitProfile, draw:(s:string)=>number) {
  const {id}=spec;
  let start=Infinity,lastDrink=-Infinity;
  const interval=(3.1+2*draw("bladder"))*hour;
  const restAfter=(2+2.5*draw("break"))*hour;
  const thirstAt=.37+.16*draw("water");
  function remember(o:Option,now:number) {
    if (o.verb==="use" && o.params.action==="drink") lastDrink=now;
  }
  function options(w:World,view:WorldView,menu:ReturnType<World["targets"]>,legal:Option[],add:(o:Option)=>void,
    needs:Needs,body:BodyBudget|undefined,departing:boolean,wish?:LifePull) {
    const me=w.of(id),now=w.seconds(),room=w.zoneOf(id),place=w.placeOf(id);
    start=Math.min(start,now);
    const done=(action:string)=>me.finished?.get(action) ?? -Infinity;
    const drank=Math.max(lastDrink,done("drink water"),done("drink"));
    const thirst=body?.hydration ?? capped((now-Math.max(start-1200,drank))/(4*hour));
    const toilet=done("use toilet");
    const bladder=capped((now-Math.max(start-interval*(.2+.49*draw("bathroom")),toilet))/interval
      +(drank>toilet && now-drank>900 ? .11 : 0));
    const cleaned=Math.max(done("wash hands"),done("take shower"));
    const hands=toilet>cleaned;
    const lastWash=Math.max(cleaned,done("wash face"));
    const hygiene=hands ? 1 : capped((now-Math.max(start-hour*draw("washed")*7,lastWash))/(10*hour));
    const lastRest=Math.max(done("rest"),done("lie down"));
    const rest=capped((now-Math.max(start-restAfter*(body?.fatigue ?? 0),lastRest))/restAfter)*needs.tiredness;
    const bedtime=nightDistance(view.minute,profile.bedtimeMin);
    const sleepy=bedtime>=-20 && bedtime<270 && needs.tiredness>.65;
    const home=place?.kind==="home" && place.id===spec.home;
    const nearWake=view.minute>=profile.wakeStartMin && view.minute<=profile.wakeEndMin+40;
    const grooming=nearWake || bedtime>=-45 && bedtime<20;
    const brush=grooming && now-done("brush teeth")>7*hour;
    const shower=grooming && now-done("take shower")>18*hour && draw("shower")>(nearWake ? .44 : .15);
    const face=nearWake && now-Math.max(done("wash face"),done("take shower"))>8*hour;
    const bathroom=hands || bladder>.79 || brush || shower || face || hygiene>.87;
    const history=body?.history;
    const wantsCup=!history || thirst>thirstAt*(profile.morningHabit ? .24 : .48);
    const drinkSoon=now-drank>90*60 && thirst>thirstAt;
    const finishedCup=now-drank<90*60;
    const hasDrink=me.openCup || me.items.some(i=>i.use==="drink");
    const hot=now-Math.max(done("make mate"),done("make tea"),done("make coffee"))<600;
    for (let i=legal.length-1;i>=0;i--) {
      const o=legal[i]!;
      if (o.motive?.startsWith("resume my ")) continue;
      if (o.goal==="wash" || o.goal==="rest" && (rest<.43 && !wish || sleepy)
        || (o.goal==="drink" || o.goal==="pour") && !hot && (!wantsCup || finishedCup || !!hasDrink || drank> -Infinity && !drinkSoon)
        || o.goal==="sip" && !me.openCup && !hot && finishedCup) legal.splice(i,1);
    }
    const uses=menu.dependent?.["use.action"]?.options ?? {};
    const reach=(to:string,thing:string,action:string,goal:string,motive:string,seconds:number) => {
      const drive=goal==="sleep" ? "tiredness" : "comfort";
      if (room===to && uses[thing]?.includes(action))
        add({verb:"use",params:{thing,action},drive,goal,motive,finish:true,requiresSec:seconds});
      else if (room!==to && menu.fields["go.to"]?.includes(to))
        add({verb:"go",params:{to},drive,goal,motive,finish:false});
    };
    if (home && !departing && !w.activeTasks.has(id)) {
      if (bathroom && (hands || bladder>.79 || !legal.some(o=>o.goal==="wipe stove" || o.goal==="tend pan"))) {
        if (hands) reach("bathroom","sink","wash hands","wash","wash after the toilet",30);
        else if (bladder>.79) reach("bathroom","toilet","use toilet","toilet","need the toilet",120);
        else if (brush && (!shower || draw("shower first")<.5)) reach("bathroom","sink","brush teeth","wash","usual time to brush",120);
        else if (shower) reach("bathroom","shower","take shower","wash","usual time to shower",420);
        else if (face) reach("bathroom","sink","wash face","wash","wash after waking",35);
        else reach("bathroom","sink","wash hands","wash","hands need washing",30);
      }
      if (drinkSoon && (!hasDrink || thirst>.68)) reach("kitchen","tap","drink water","water","thirsty",22);
      // A rest that this person means to take. Care knows the bed and the sofa.
      if (wish && !bathroom && !sleepy && !legal.some(o=>o.goal==="rest"))
        for (const [to,thing,action] of [["bedroom","bed","lie down"],["living room","sofa","rest"]] as const)
          if (draw("rest place")<.5===(to==="bedroom")) reach(to,thing,action,"rest","a rest I need",wish.seconds ?? 60*Math.round(6+14*draw("rest time")));
      if (sleepy && !bathroom) reach("bedroom","bed","sleep","sleep","my usual bedtime",0);
    }
    return {...(history && {history,wantsCup}),thirst,hygiene,bladder,hands,rest,sleepy,bedtime};
  }
  return {options, clock:checkpoint({},()=>({start,lastDrink}),state=>{({start,lastDrink}=state);}),remember};
}

export function careScore(f:PersonalFacts,o:Option,add:(name:string,points:number)=>void) {
  const c=f.care;
  if (!c) return;
  if (o.goal==="sleep") add("sleep pressure near bedtime",6+Math.min(4,c.bedtime/10));
  if (o.goal==="rest") add("time since I rested",3*(c.rest-f.needs.tiredness));
  if (o.goal==="wash") add(o.motive ?? "washing",c.hands ? 10 : 3.5+3*(c.hygiene-f.needs.comfort));
  if (o.goal==="toilet") add("bladder pressure",10*c.bladder-3*f.needs.comfort);
  if (o.goal==="drink" && c.wantsCup) add("ready for my usual cup",5*c.thirst);
  if (o.goal==="water") add("hydration deficit",9*c.thirst-3*f.needs.comfort);
}
