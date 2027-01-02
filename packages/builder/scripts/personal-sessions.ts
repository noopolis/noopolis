import { checkpoint } from "./personal-checkpoint.ts";
import { workPhase, type PriorDay } from "./personal-history.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { freeTime } from "./personal-free.ts";
import type { Option, PersonalFacts, Persona } from "./personal-types.ts";
import type { World } from "./society-world.ts";

// A session is a piece of work, not the entire project. Short discrete jobs are
// different: cutting the same piece or writing the same list twice has no point.
const activities:Record<string,string[]>={
  drawing:["draw","sketch"], read:["read"], watch:["watch"], "look outside":["look outside"],
  music:["practice","play"], sewing:["sew mask","hem"], laptop:["use laptop"], writing:["write"],
  shopping:["write list"], cut:["cut cardboard"],
};
const topic:Record<string,RegExp>={
  drawing:/\b(?:draw|sketch|picture)\b/i, read:/\b(?:read|chapter|book)\b/i,
  watch:/\b(?:watch|news|television)\b/i, music:/\b(?:play|practice|song)\b/i,
  "look outside":/\b(?:outside|window|balcony)\b/i,
};

export function sessions(spec:AgentMindSpec,p:Persona,draw:(name:string)=>number) {
  const {id}=spec;
  let freeSince:number|undefined;
  const breaks=new Map<string,number>();
  const breakSec=65+Math.round(75*draw("quiet"));
  const span=(goal:string)=>3600*(2+3*draw("return/"+goal));
  const minutes=(goal:string)=> {
    if (goal==="laptop" || goal==="sewing") return 24+Math.round(38*p.diligence);
    if (goal==="watch") return 20+Math.round(30*draw("episode"));
    if (goal==="look outside") return 1+Math.round(3*draw("window"));
    return 12+Math.round(30*draw("interest/"+goal));
  };
  function update(w:World,choices:Option[],exits:readonly string[],due:PersonalFacts["due"],initial:boolean,history?:PriorDay,own?:ReturnType<typeof freeTime>) {
    const me=w.of(id),now=w.seconds(),place=w.placeOf(id);
    const busy=w.activeTasks.has(id);
    if (busy) freeSince=undefined;
    freeSince ??=now;
    const free=now-freeSince;
    const done=(goal:string)=>Math.max(...(activities[goal] ?? []).map(action=>me.finished?.get(action) ?? -Infinity));
    const complete=(goal:string)=> {
      const t=done(goal);
      if (t===-Infinity) return false;
      if (goal==="shopping" || goal==="cut") return true;
      const subject=topic[goal];
      // A pastime is never used up. Its appeal fades and returns.
      if (own && goal in topic || own && ["sewing","laptop","writing"].includes(goal)) return false;
      if (subject && me.heard.some(l=>l.called && !l.toward && l.band==="clear" && l.untilSec!==undefined
        && l.untilSec>t && l.untilSec<=now && now-l.untilSec<120 && subject.test(l.text))) return false;
      return now-t<span(goal);
    };
    const quiet=!busy && place?.kind==="home" && place.id===spec.home;
    const bored=quiet && free>breakSec;
    const finished=Object.keys(activities).filter(complete);
    const resuming=new Set(choices.filter(o=>o.motive?.startsWith("resume my ")).map(o=>o.goal));
    for (let i=choices.length-1;i>=0;i--) {
      const o=choices[i]!,goal=o.goal;
      if (o.motive?.startsWith("resume my ")) continue;
      if (resuming.has(goal) || finished.includes(goal) || goal==="tools" && finished.includes("cut") && o.params.item==="scissors") {
        choices.splice(i,1);
        continue;
      }
      if (!activities[goal] || goal==="shopping" || goal==="cut") continue;
      const spanSec=60*minutes(goal);
      const phase=initial && history ? workPhase(history,p.diligence,draw,spanSec) : undefined;
      if (phase?.until && o.drive==="duty" && o.motive) breaks.set(goal,now+phase.until);
      if (bored && !o.motive && !own) o.motive="change of activity";
      if (!o.session || initial && !history && o.session.elapsedSec) continue;
      // A person who knows when they must go can choose a shorter session.
      const available=due ? Math.max(60,due.seconds-45) : Infinity;
      const length=Math.min(!initial && own?.sitting(goal,now) || spanSec,available);
      if (phase) {
        const elapsed=o.session.elapsedSec ? phase.elapsed : 0;
        o.session.elapsedSec=elapsed;
        o.requiresSec=o.session.durationSec=Math.min(spanSec-elapsed,available);
      } else if (length>o.session.durationSec) o.requiresSec=o.session.durationSec=length;
    }
    if (bored && exits.includes("living room") && !choices.some(o=>o.params.to==="living room") &&
        !finished.includes("look outside") && draw("window")>.15) {
      choices.push({verb:"go",params:{to:"living room"},goal:"look outside",drive:"curiosity",finish:false,motive:"a look out my window"});
    }
    const pause=choices.find(o=>o.verb==="wait");
    // Time to myself is an act with a place once my free time has its own owner. Waiting is then only a breath between two things.
    if (quiet && !own && pause && free>breakSec && !pause.params.for) {
      pause.params.for="a quiet moment";
      pause.requiresSec=breakSec+Math.round(100*draw("pause/"+Math.floor(now/600)));
    }
    const away=[...breaks].filter(([,until])=>until>now).map(([g])=>g);
    return {free,finished,bored,...(history && {breakSec}),...(away.length && {away})};
  }
  // Recover the appeal of a pastime. Actual work done still counts for this session.
  function recover(w:World,goal:string) {
    return activities[goal]?.some(act=>w.of(id).finished?.has(act));
  }
  return {update, clock:checkpoint({breaks},()=>({freeSince}),state=>{({freeSince}=state);}),recover,remember(o:Option){breaks.delete(o.goal);if (o.verb!=="wait" && !o.speech) freeSince=undefined;}};
}
