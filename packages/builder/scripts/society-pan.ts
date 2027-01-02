import { walkingSecondsLeft } from "./society-indoor-walk.ts";
import type { World } from "./society-world.ts";
import type { HomeTask } from "./society-task-state.ts";
import { kitchenDistance } from "./society-kettle.ts";

// Assumptions in simulated seconds. Residue requires continued heat beyond
// the cooking period. It cannot appear during attended work or after a reset.
const overrun=45;
const vent=75;
const hot=(t:HomeTask)=>t.prop==="stove" && ["cook","heat food","tend pan"].includes(t.action);

export function panEnd(w:World,t:HomeTask,done:boolean,reason:string,now:number) {
  const {place,agent,taskId}=t;
  if (done && t.action==="wipe stove" && w.kitchen.pans.get(place)?.mess) {
    w.kitchen.pans.delete(place);
    w.log("pan-clean",{agent,place,taskId});
    return;
  }
  if (done || !hot(t) || now<=t.startedSec || !/^(?:moved|left)/.test(reason)) return;
  // A stop button, a text message or changed attention at the stove is
  // not a departure. Check physical movement, including a walk out of town.
  const leaving=w.placeOf(agent)?.id!==place || w.zoneOf(agent)!=="kitchen"
    || (w.changes.rules<11 ? w.roomWalks.has(agent) : walkingSecondsLeft(w,agent)>0)
    || w.record.some(e=>e.tick===w.currentTick() && e.agent===agent && e.kind==="go");
  if (!leaving) return;
  const due=t.startedSec+t.durationSec;
  w.kitchen.pans.set(place,{task:t,left:now,due,spill:due+overrun,mess:false,noticed:new Map()});
  w.log("pan-left",{agent,place,taskId});
}

export function advancePans(w:World,now:number) {
  for (const [place,pan] of w.kitchen.pans) {
    if (!pan.mess && now>=pan.spill) {
      pan.mess=true;
      w.changes.forget(pan.task.taskId,"pan spoiled",now);
      pan.settle?.(true,true);
      delete pan.settle;
      w.log("pan-mess",{place,taskId:pan.task.taskId});
    }
    if (now>pan.spill+vent) continue;
    for (const id of w.state.keys()) {
      if (w.sleeping(id)) continue;
      const distance=kitchenDistance(w,id,place);
      if (!Number.isFinite(distance)) continue;
      // Open-plan areas share air. An enclosed room delays and weakens the smell.
      const throughDoor=distance>8, travel=distance*2+(throughDoor?25:0);
      const age=now-pan.left-travel;
      if (age<8) continue;
      const strength=age>=(throughDoor?65:35)?"strong":"faint";
      const before=pan.noticed.get(id);
      if (before===strength || before==="strong") continue;
      pan.noticed.set(id,strength);
      w.kitchen.scents.set(id,{strength,place,at:now});
      w.log("smell",{agent:id,place,strength});
      w.notify(id,strength==="strong"?"Something smells like it is burning.":"A faint smell of hot food.","smell from the kitchen");
    }
  }
}

export function tendPan(w:World,place:string,agent:string) {
  const pan=w.kitchen.pans.get(place);
  if (!pan || pan.mess) return;
  w.kitchen.pans.delete(place);
  const old=pan.task;
  if (old.agent!==agent) w.changes.forget(old.taskId,"another cook took over",w.seconds());
  return {durationSec:Math.max(1,Math.ceil(pan.due-w.seconds())),timing:"remaining" as const,
    pantryTaskId:old.pantryTaskId ?? old.taskId,
    ...(old.agent===agent && {resumedFrom:old.taskId})};
}
