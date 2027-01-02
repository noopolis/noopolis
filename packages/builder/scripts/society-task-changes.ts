import { rulesOf, type RecordedRules } from "./society-rules.ts";
import type { WorldView } from "./society-bodies.ts";
import type { DishSignal } from "./society-dish-signal.ts";
import type { ThingsSignal } from "./society-thing-signal.ts";
import type { GestureSignal } from "./society-gesture-signal.ts";
import type { HomeTask } from "./society-task-state.ts";

export type HomeActionEvent = Omit<HomeTask,"startedSec"> & {kind:"home-action"};
export interface TaskChange {
  kind:"task-change";
  tick:number;
  minute:number;
  time:string;
  atSec:number;
  agent:string;
  taskId:string;
  segmentId:string;
  status:"paused"|"resumed"|"dropped";
  reason:string;
  remainingSec:number;
  action:string;
  prop:string;
  place:string;
  room:string;
}
export interface TaskRecording {
  /** Old recordings have different choice rules and no task-change events. */
  recordedRules?: RecordedRules;
  onTaskSignal?:(event:TaskChange|HomeActionEvent|GestureSignal|DishSignal|ThingsSignal)=>void;
}

// A segment is one continuous stretch of work. Only the segment changes
// when a person returns to the same task after an interruption.
export function taskChanges(view:WorldView,log:(kind:string,row:Record<string,unknown>)=>void,options:TaskRecording) {
  const on=rulesOf(options.recordedRules),{rules}=on;
  const post=rules>=11 ? options.onTaskSignal : undefined;
  const roots=new Map<string,string>();
  const paused=new Map<string,HomeTask>();
  const causes=new Map<string,string>();
  function send(t:HomeTask,status:TaskChange["status"],reason:string,atSec:number,remainingSec:number) {
    const {agent,prop,action,place,taskId:segmentId}=t;
    const taskId=roots.get(segmentId) ?? segmentId,room=t.zone ?? t.room;
    const e:TaskChange={minute:view.minute,time:view.time,tick:view.tick ?? 0,kind:"task-change",
      atSec,agent,taskId,segmentId,status,reason,remainingSec,action,prop,place,room};
    log(e.kind,{...e});
    post?.(e);
    post?.({kind:"home-action",agent,taskId:segmentId,prop,action,room,place,
      durationSec:status==="resumed"?remainingSec:0,...(status==="resumed" && t.resumedFrom && {resumedFrom:t.resumedFrom})});
  }
  function stop(t:HomeTask,at:number,reason:string,keep:boolean) {
    if (rules<11) return;
    if (keep) paused.set(t.taskId,t);
    send(t,keep?"paused":"dropped",causes.get(t.agent) ?? reason,at,Math.max(0,t.startedSec+t.durationSec-at));
    if (!keep) roots.delete(t.taskId);
  }
  function resume(t:HomeTask) {
    const prior=t.resumedFrom;
    if (rules<11 || !prior) return;
    roots.set(t.taskId,roots.get(prior) ?? prior);
    roots.delete(prior);
    paused.delete(prior);
    send(t,"resumed","returned to unfinished work",t.startedSec,t.durationSec);
  }
  function forget(segment:string,reason:string,at:number) {
    const t=paused.get(segment);
    if (!t) return;
    send(t,"dropped",reason,at,0);
    paused.delete(segment);
    roots.delete(segment);
  }
  return {...on,posts:!!post,stop,resume,forget,causes,
    restorePause:(task:HomeTask)=>paused.set(task.taskId,task),
    finish:(segment:string)=>roots.delete(segment),
    reset(){roots.clear();paused.clear();causes.clear();}};
}
