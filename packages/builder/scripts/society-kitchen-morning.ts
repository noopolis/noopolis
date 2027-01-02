import type { World } from "./society-world.ts";
import type { HomeTask } from "./society-task-state.ts";

/** Save timers and individual signals. A callback belongs to the old pantry. */
export function saveAppliances({kitchen}:World) {
  const pans=[...kitchen.pans].map(([place,p])=>({
    place,task:{...p.task},left:p.left,due:p.due,spill:p.spill,mess:p.mess,noticed:[...p.noticed],
  }));
  return structuredClone({pans,heating:[...kitchen.heating],heard:[...kitchen.heard],scents:[...kitchen.scents]});
}

const earlier=(t:HomeTask)=>({...t,taskId:"before/"+t.taskId,...(t.pantryTaskId && {pantryTaskId:"before/"+t.pantryTaskId})});

export function loadAppliances({kitchen}:World,saved:ReturnType<typeof saveAppliances>,
  settle:(task:string,done:boolean,discarded:boolean)=>void) {
  for(const [id,v] of saved.heard) kitchen.heard.set(id,{...v});
  for(const [id,v] of saved.scents) kitchen.scents.set(id,{...v});
  for(const [place,t] of saved.heating) kitchen.heating.set(place,earlier(t));
  for(const {place,noticed,task:prior,...pan} of saved.pans) {
    const task=earlier(prior);
    kitchen.pans.set(place,{...pan,task,noticed:new Map(noticed),
      ...(!pan.mess && {settle:(done:boolean,discarded:boolean)=>settle(task.pantryTaskId ?? task.taskId,done,discarded)})});
  }
}
