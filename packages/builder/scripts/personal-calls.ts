import { checkpoint } from "./personal-checkpoint.ts";
import { callsByName } from "./society-spoken-address.ts";
import { resolveHomeRoom } from "./society-home-rooms.ts";
import { requestedItem } from "./personal-loans.ts";
import type { World, HeardLine } from "./society-world.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { Option, PersonalFacts, PersonalCall } from "./personal-types.ts";

// Never infer words behind a mask. A transport address alone cannot turn
// a missing name in a partial line into evidence of being called.
function callOf(w: World, spec: AgentMindSpec, line: HeardLine, talk?: (w: World, text: string) => boolean): PersonalCall | undefined {
  const { id } = spec, now = w.seconds();
  if (line.read || !line.called || line.toward || !line.speaker || line.band === "gist"
      || line.place !== spec.home || w.placeOf(id)?.id !== line.place
      || line.untilSec === undefined || line.untilSec > now || now - line.untilSec > 35) return;
  // An answer in a talk is no call, whatever words it holds: "Nothing on right now." asks for no help.
  if (line.band === "clear" && talk?.(w, line.text)) return;
  const named = callsByName(line.text,spec.name,w.handles.get(id),id);
  const speaker = w.who(line.speaker);
  if (!speaker || speaker === id || (line.band === "partial" && !named)) return;
  const tie = spec.ties?.find(t=>t.other===speaker);
  const warmth = tie ? (tie.strength ?? 3)/5 : spec.knows?.includes(speaker) ? .55 : .05;
  const from = resolveHomeRoom(line.originRoom ?? line.spot ?? "");
  const item = line.band === "clear" && requestedItem(line.text);
  const help = /\b(?:help|come (?:here|over|quickly)|lend (?:me )?a hand|need you)\b/i.test(line.text);
  const urgent = /\b(?:quick|hurry|urgent|right now|hurt|emergency|help!)\b/i.test(line.text);
  const alone = named && line.text.trim().split(/\s+/).length === 1;
  if (!help && !urgent && !alone && line.band !== "partial" && !(item && from && from !== w.zoneOf(id))) return;
  if (line.band === "clear" && /\b(?:don't|no need|do not|can't|never)\b/i.test(line.text)) return;
  const task = w.activeTasks.get(id);
  const elapsed = task?.elapsedSec ?? 0;
  const progress = task ? Math.max(0,Math.min(1,(now-task.startedSec+elapsed)/(task.durationSec+elapsed))) : 0;
  return {source:line.line,speaker, ...(from && {from}), ...(item && {item}), warmth, progress, ...(task && {secondsLeft:Math.max(0,task.durationSec+task.startedSec-now)}),
    urgency:line.band==="partial" ? "unclear" : urgent || /help!/i.test(line.text) ? "urgent" : help || item ? "help" : "name"};
}

/** `talk`: true for a line that this person reads as part of a talk. */
export function personalCalls(spec:AgentMindSpec, talk?: (w: World, text: string) => boolean) {
  let approaching: {call:PersonalCall; until:number} | undefined;
  let last: PersonalCall | undefined;
  function notice(w:World) {
    for (const line of w.of(spec.id).heard) {
      const call=callOf(w,spec,line,talk);
      if (call) return {line,call};
    }
    return undefined;
  }
  function listen(w:World,near:PersonalFacts["inEarshot"]) {
    const fresh=notice(w);
    if (fresh) {
      fresh.line.read=true;
      return last=fresh.call;
    }
    const pending=approaching;
    if (!pending) return;
    if (w.seconds()>pending.until || w.placeOf(spec.id)?.id!==spec.home) { approaching=undefined; return; }
    if (w.zoneOf(spec.id)!==pending.call.from) return;
    approaching=undefined;
    if (near.some(n=>n.id===pending.call.speaker)) return last={...pending.call,arrived:true};
  }
  function remember(o:Option,now:number) {
    if (o.goal==="approach call" && last) approaching={call:last,until:now+40};
  }
  return {notice,listen,remember,clock:checkpoint({},()=>({approaching,last}),state=>{({approaching,last}=state);})};
}

export function responses(w:World,id:string,call:PersonalCall,exits:readonly string[],near:boolean,add:(o:Option)=>void) {
  const task=w.activeTasks.get(id);
  const to=call.from;
  if (!near && to && w.zoneOf(id)!==to && exits.includes(to) && !w.fixed(id))
    add({verb:"go",params:{to},goal:"approach call",drive:"company",finish:false});
  const listener=call.speaker;
  const reply=(fact:string,pause=false) => add({verb:"say",params:{to:"@"+w.handles.get(listener),...(!near && {volume:"shout"})},
    goal:pause?"attend":"call back",drive:"company",finish:true,
    ...(pause && task && {pauseTask:task.taskId}),
    speech:{act:"answer",listener,topic:"work",source:call.source,fact,expression:{shared:true}}});
  reply(call.urgency==="unclear" ? "What was that?" : call.arrived ? "I'm here." : "I hear you.");
  if (near && task && (call.urgency==="help" || call.urgency==="urgent")) reply("What do you need?",true);
}

// Each alternative competes with simply staying at work. A call to a distant
// room can be answered without pretending that the caller is still there.
export function callScore(f:PersonalFacts,o:Option,add:(reason:string,value:number)=>void) {
  const c=f.call;
  if (!c || !["approach call","attend","call back"].includes(o.goal)) return false;
  const pause=o.goal!=="call back";
  add("called",c.arrived ? 12 : pause ? 2 : 3.6);
  add("familiar voice",c.warmth*(pause?4:1.6));
  add("willing to talk",f.persona.sociability);
  add("fatigue and discomfort",-(f.needs.tiredness+f.needs.comfort)*(pause?1.8:1));
  if (pause) {
    add("urgency heard",c.urgency==="urgent"?11:c.urgency==="help"?4:c.urgency==="unclear"?1:0);
    if (f.busy) {
      add("work already done",-(2+3*f.persona.diligence)*c.progress);
      if ((c.secondsLeft ?? Infinity)<10) add("about to finish",-3);
    }
  } else if (c.urgency==="urgent") add("urgent reply",3);
  return true;
}
