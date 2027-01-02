import { GROCERY_XY, groceryWalk } from "@noopolis/model";
import type { HomeTask } from "./society-task-state.ts";
import type { World } from "./society-world.ts";
import type { Acted } from "./society-world-types.ts";
import { openStations } from "./society-open-work.ts";
import { STAFF_ROOM, CLOSED, stations } from "./society-staff-room.ts";

export function walkStaff(w:World,id:string,to:string,acted:Acted,onSpot?: (id:string,place:string,spot:string)=>void) {
  const me=w.of(id),place=w.placeOf(id),rooms=w.staffRooms;
  const prior=rooms.visits.get(id);
  if (!place || (!prior && to!==STAFF_ROOM)) return;
  const fixture=rooms.fixtures.get(place.id);
  if (!fixture || !rooms.knows(id,place.id,me,w.seconds())) return "That door is not available.";
  if (prior && to!==prior.from) return "Return to "+prior.from+" first.";
  if (w.activeTasks.has(id)) return "Finish what you are doing first.";
  const v=prior ?? {place:place.id,from:me.spot ?? (w.changes.burn ? openStations(w,id)[0] : undefined) ?? "work station",position:w.earshot(id).xy ?? GROCERY_XY.checkout,inside:false,closed:false};
  const from=prior ? fixture.xy : v.position, destination=prior ? v.position : fixture.xy;
  const seconds=Math.max(6,groceryWalk(from,destination).seconds);
  const passing=prior ? "returning to "+v.from : "going to the back";
  function spot(name:string,fields:Record<string,unknown>={}) {
    Object.assign(me,{spot:name,since:w.time(),outside:false,sitting:false});
    w.log("spot",{agent:id,place:place!.id,spot:name,...fields});
    onSpot?.(id,place!.id,name);
  }
  v.inside=false;
  v.closed=false;
  rooms.visits.set(id,v);
  w.offers=w.offers.filter(o=>o.from!==id && o.to!==id);
  w.roomWalks.set(id,{start:w.seconds(),seconds,from,to:destination,destination:to,
    active:()=>w.placeOf(id)===place && me.spot===passing && !w.sleeping(id),
    settle(cancelled) {
      if (cancelled || prior) {
        rooms.visits.delete(id);
        if (w.placeOf(id)===place && me.spot===passing) spot(v.from);
        return;
      }
      v.closed=[...rooms.visits.values()].some(other=>other.place===place!.id && other.inside);
      v.inside=!v.closed;
      if (v.closed) rooms.retry.set(id,w.seconds()+180);
      spot(v.closed?CLOSED:STAFF_ROOM,{door:v.closed?"shut":"entered"});
      w.notify(id,v.closed?"The staff bathroom door is shut.":"You enter the staff bathroom.");
    }});
  spot(passing,{walkSec:seconds});
  acted(id,prior?"walks back to "+v.from:"walks to the back");
  return "You start walking to "+to+". About "+seconds+"s to get there.";
}

export function staffUse(w:World,id:string,thing:string,action:string,acted:Acted,start?: (task:Omit<HomeTask,"startedSec">)=>void) {
  const visit=w.staffRooms.visits.get(id);
  if (!visit) return;
  const station=stations[thing];
  if (!visit.inside || station?.action!==action || !start) return "That fixture is out of reach.";
  if (w.activeTasks.has(id)) return "You are busy.";
  const task={agent:id,taskId:"task-"+(w.record.length+1),place:visit.place,room:STAFF_ROOM,
    prop:thing,action,durationSec:station.seconds};
  w.log("used",{...task,thing});
  start(task);
  acted(id,"takes a break");
  return "You start to "+action+" ("+station.seconds+"s).";
}
