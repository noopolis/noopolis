import { morningWorldCode as worldCode } from "../src/simulation/live/index.ts";
import { carryEquipment } from "./personal-morning-items.ts";
import { carries } from "./society-speech-delivery.ts";
import { passingSpots } from "./society-encounters.ts";
import { questionForCompanion } from "./society-spoken-address.ts";
import { sha256Hex } from "@noopolis/model";
import type { Checkpoint } from "./personal-checkpoint.ts";
import type { SleepState } from "./society-sleep.ts";
import type { World } from "./society-world.ts";
import type { HomeTask } from "./society-task-state.ts";
import type { SocietyOptions } from "./society-options.ts";
import { seatRefusal } from "./society-servings.ts";
import { openStations } from "./society-open-work.ts";
import { counterOf } from "./personal-counter.ts";
import { CURRENT_RULES } from "./society-rules.ts";

import type { Budget, Morning, MorningInput, PrivateMorning } from "./personal-morning-types.ts";
import { stillHasTools } from "./society-tasks.ts";

const digest = (data: unknown) => sha256Hex(JSON.stringify(data, (_,v) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v));

/** Hash simulation inputs, never the path, model address, capture options or UI. */
export function morningKey(o: SocietyOptions, m: MorningInput, code=worldCode) {
  const {agents, residents, places, seeds, seed, packages, networks, clothing, contagion, startDate, calendarPlace, focusPlace, personalVoices, mindConfig} = o;
  const {liveSession, teams, civics, population, populationSettings,worldFiles,places:layout,outdoorPlaces,behaviorSettings,people}=m.project;
  const rule = o.recordedRules ?? CURRENT_RULES;
  const input = digest({code,agents,residents,places,seeds,packages,networks,clothing,contagion,startDate,calendarPlace,focusPlace,
    voices:personalVoices ?? [],lives:o.personalLives,goals:o.personalProjects,mindConfig,liveSession,teams,civics,population,populationSettings,worldFiles,layout,outdoorPlaces,behaviorSettings,people});
  return {format:"morning-1" as const,scene:m.project.id,startMinute:m.startMinute,seed,rule,input};
}

export function sealMorning(key: ReturnType<typeof morningKey>, people: PrivateMorning[], moves?: Morning["moves"], food?:Morning["food"], market?:Morning["market"]): Morning {
  const data={...key,people,...(moves && {moves}),...(food && {food}),...(market && {market})};
  return {...data,checksum:digest(data)};
}

export function readMorning(saved:unknown,key:ReturnType<typeof morningKey>,agents:readonly {id:string}[]) {
  if (!saved || typeof saved!=="object") return;
  const m=saved as Morning;
  if (Object.entries(key).some(([k,v])=>m[k as keyof Morning]!==v)) return;
  if (!Array.isArray(m.people) || m.people.length!==agents.length || !m.people.every((p,i)=>p.id===agents[i]?.id)
    || digest({...key,people:m.people,...(m.moves && {moves:m.moves}),...(m.food && {food:m.food}),...(m.market && {market:m.market})})!==m.checksum) throw Error("Damaged morning state.");
  return m;
}

export function collectMorning(w:World,clocks:Map<string,Checkpoint>,budget:(id:string)=>Budget|undefined,sleepState:(id:string)=>SleepState|undefined):PrivateMorning[] {
  return [...clocks].map(([id,c])=>{
    const me=w.of(id),body=budget(id),work=w.activeTasks.get(id);
    const sleep=sleepState(id), place=w.placeOf(id)?.id;
    const inHand=work ? me.items.filter(item=>item.id===work.toolId || item.id===work.materialId) : [];
    const serving=work?.action==="eat" && {label:inHand[0]?.label ?? w.shelf?.(id)?.served?.(work.taskId) ?? "serving at table",portionSec:work.portionSec ?? work.durationSec};
    const bathroom=w.bathroomVisit(id);
    return {id,inHand,...(bathroom && {bathroom}),...(me.outside && {outside:true}),...(serving && {serving}),...(me.openCup && {cup:{...me.openCup}}),...(sleep && {sleep:{...sleep}}),...(place && {place}),...(me.spot && {spot:me.spot}),...(me.sitting && {sitting:true}),memory:c.save(),...(body && {body}),finished:[...me.finished ?? []],
      listening:w.speech.listening(id), signs:[...me.seenSigns], attention:{
        ...(me.gestures && {gestures:me.gestures}), ...(me.witnessedNods && {witnessedNods:me.witnessedNods}),
        ...(me.waitingFor && {waitingFor:me.waitingFor}), ...(me.clockWait && {clockWait:me.clockWait})},
      heard:me.heard.slice(),said:me.said.slice(),...(work && {work:{...work}}),
      paused:w.workProgress.saved(id,w.seconds())};
  });
}

/** The scene supplies each building. A home without a fixed starting spot can keep the resident's room. */
export function settleMorning(w:World,m:Morning,restore:(id:string,sleep:SleepState,minute:number)=>void,post:SocietyOptions["post"]) {
  for (const p of m.people) {
    const place=w.placeOf(p.id), me=w.of(p.id);
    const station=place && place.id===p.place && p.spot && openStations(w,p.id).includes(p.spot);
    const atCounter=w.changes.counter && p.spot && p.spot===counterOf(w,place)?.spot;
    const same=place && place.id===p.place && (place.kind==="home" || station || atCounter);
    if(p.sleep) restore(p.id,p.sleep.asleep && !same ? {...p.sleep,asleep:false,stage:"awake"} : p.sleep, m.startMinute-1);
    if(!same || p.sleep?.asleep || me.spot) continue;
    if(p.outside && place.kind==="home") me.outside=true;
    if(!p.spot || p.spot==="outside") continue;
    me.spot=p.spot;
    me.sitting=!!p.sitting;
    post({kind:"spot",agent:p.id,place:place.id,room:p.spot,...(p.sitting && p.spot==="bedroom" && {onBed:true})});
  }
}

/** Only work and what is in use can cross the cut. The scene still owns its stock. */
function mismatch(w:World,task:HomeTask,id:string,m:Morning): string | undefined {
  const here=w.placeOf(id);
  if (task.agent!==id) throw Error("Morning task belongs to another person.");
  if (!here || here.id!==task.place) return "left the place";
  if (w.sleeping(id)) return "fell asleep";
  if (task.room && task.room!==w.zoneOf(id) && task.room!==w.roomOf(id)) return "left the room";
  if (task.zone && task.zone!==w.zoneOf(id)) return "left the work area";
  if ((task.toolId || task.materialId) && !stillHasTools(w,task)) return "materials out of reach";
  const seat=seatRefusal(w,id,task.prop,task.action);
  if (seat) return seat;
  if (w.workInSight(id).exclusive.has(task.prop)) return "equipment occupied";
  if (task.action==="eat") return; // A started portion is already served and is never drawn from fresh stock.
  if (task.open) return openStations(w,id).includes(task.prop) ? undefined : "work station out of reach";
  const claim=task.pantryTaskId ?? task.taskId;
  if(m.food?.households.some(row=>row.homeId===task.place && row.claims?.some(([key])=>"before/"+key===claim))) return;
  if (!m.food && (task.pantryTaskId || /^(cook|prepare|pour|make (?:tea|mate|coffee)|unpack|wipe|restock|unload|pack lunch)/.test(task.action)))
    return "food or goods from before the scene are not present";
  if (!w.targets(id).dependent?.["use.action"]?.options[task.prop]?.includes(task.action)) return "action unavailable here";
}

export function restoreMorning(w:World,clocks:Map<string,Checkpoint>,m:Morning,
  restoreBudget:(id:string,b:Budget)=>void,post:SocietyOptions["post"]) {
  const now=w.seconds();
  if (w.homeMinute()!==m.startMinute) throw Error("Wrong clock for morning state.");
  w.log("personal-morning",{checksum:m.checksum,morning:m});
  if(m.food) w.log("made-stock",{...m.food});
  for (const p of m.people) {
    const {id}=p, me=w.of(id), saved=p.work;
    const c=clocks.get(id);
    if (!c) throw Error("Unknown person in morning state.");
    c.load(p.memory);
    if (p.body) restoreBudget(id,p.body);
    me.finished=new Map(p.finished);
    if(p.cup && (m.food || p.cup.place===w.placeOf(id)?.id) && !me.openCup) me.openCup={...p.cup};
    me.seenSigns=new Set(p.signs);
    Object.assign(me,p.attention);
    if(p.bathroom) w.restoreVisit(id,p.bathroom);
    me.said.push(...p.said.map(l=>({...l,line:"before/"+l.line})));
    me.heard.push(...p.heard.map(l=>({...l,line:"before/"+l.line})));
    for (const savedPause of p.paused) {
      const paused={...savedPause,taskId:"before/"+savedPause.taskId};
      // Paused work can be in another room. Reach matters when it is resumed.
      const reason=paused.place!==w.placeOf(id)?.id ? "left the place" : undefined;
      if(!reason && w.workProgress.pause(paused,paused.at,true)) w.changes.restorePause(paused);
      else w.changes.stop(paused,now,reason ?? "cannot resume here",false);
    }
    if (!saved) continue;
    const elapsedSec=now-saved.startedSec, durationSec=saved.durationSec-elapsedSec;
    if (durationSec<0 || elapsedSec<=0) throw Error("Invalid morning task interval.");
    const task={...saved,taskId:"before/"+saved.taskId,...(saved.pantryTaskId && {pantryTaskId:"before/"+saved.pantryTaskId})};
    delete task.resumedFrom;
    const equipment=carryEquipment(w,p,task,m.moves===undefined);
    const reason=mismatch(w,task,id,m);
    if(reason) {
      equipment.undo();
      w.shelf?.(id)?.release?.(task.pantryTaskId ?? task.taskId);
      w.changes.stop(task,now,reason,false);
      w.log("task_end",{...task,status:"interrupted",reason});
      continue;
    }
    w.activeTasks.set(id,task);
    w.log("task-continuing",{...task,thing:task.prop,elapsedSec,remainingSec:durationSec,
      ...(equipment.moved.length && {moved:equipment.moved}), ...(p.serving && {serving:p.serving})});
    post({...task,kind:"home-action",durationSec,elapsedSec});
  }
  for(const person of m.people) restoreListening(w,person);
  w.speech.advance();
}

// Restore the original listener's mask. A move at the cut can shorten a line,
// never make it clearer or let anyone else hear it.
function restoreListening(w:World,{id,listening}:PrivateMorning) {
  for(const saved of listening) {
    const {source,voiceOnly,additional,ambient,why,addressed,byWords}=saved;
    const {speaker,range,passing}=source, line={...saved.line,line:"before/"+saved.line.line};
    const calledByWords=(words:string)=>w.calledByName(speaker,id,words) || !!passing?.replying || (!!passing?.pair && questionForCompanion(words));
    const inRange=()=>{
      if(w.sleeping(id) || w.sleeping(speaker)) return false;
      if(passing){
        const near=w.passingNear(speaker).find(person=>person.id===id);
        return !!near && carries(range,...passingSpots(near));
      }
      return w.placeOf(id)?.id===line.place && w.placeOf(speaker)?.id===line.place && carries(range,w.earshot(speaker),w.earshot(id));
    };
    w.speech.receive({id,listener:w.of(id),source,line,voiceOnly,why,inRange,
      ...(additional && {additional}),...(ambient && {ambient}),...(byWords && {calledByWords})},addressed);
  }
}
