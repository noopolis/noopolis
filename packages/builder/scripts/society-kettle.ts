import { homeRoomForArea, openPlanHome, spotDistance } from "@noopolis/model";
import { clickNote } from "./society-kitchen-state.ts";
import type { World } from "./society-world.ts";
import type { HomeTask } from "./society-task-state.ts";

export function kitchenDistance(w:World,id:string,place:string) {
  const here=w.placeOf(id);
  if (!here || here.id!==place || here.kind!=="home" || w.of(id).outside) return Infinity;
  const room=homeRoomForArea("kitchen",openPlanHome(here.setup))!;
  return spotDistance({room,outside:false},w.earshot(id));
}

function click(w:World,task:HomeTask,at:number) {
  const {place,action,taskId,agent}=task;
  w.homeProps.record(place,"kettle",action,w.nameOf(agent),w.homeMinute(),taskId);
  w.log("kettle-click",{place,taskId});
  for (const id of w.state.keys()) {
    if (w.sleeping(id)) continue;
    const distance=kitchenDistance(w,id,place);
    const hearing=w.hearingOf(id);
    if (!Number.isFinite(distance) || distance>15*hearing) continue;
    const strength=distance<=8*hearing?"clear":"muffled";
    w.kitchen.heard.set(id,{place,at,strength});
    w.log("kettle-heard",{agent:id,place,strength,...(w.changes.rules>=11 && {wake:false})});
    // Only earlier recordings used the click itself to schedule a wake.
    if (w.changes.rules<11) w.notify(id,clickNote(strength),"heard a click");
  }
}

export function kettleEnd(w:World,t:HomeTask,done:boolean,reason:string,now:number) {
  if (t.prop!=="kettle" || !/^(?:boil water|make (?:tea|mate|coffee))$/.test(t.action)) return;
  if (done) click(w,t,now);
  // Walking away stops the person's work. A switched-on electric kettle
  // still heats for the balance of its original period and switches off once.
  else if (now>t.startedSec && /^(?:moved|left|paused to listen)/.test(reason)) {
    w.kitchen.heating.set(t.place,t);
    w.log("kettle-heating",{place:t.place,taskId:t.taskId,until:t.startedSec+t.durationSec});
  }
}

export function advanceKettles(w:World,now:number) {
  for (const [place,t] of w.kitchen.heating) if (now>=t.startedSec+t.durationSec) {
    w.kitchen.heating.delete(place);
    click(w,t,now);
  }
}
