import {expect, test} from "vitest";
import {createWorld,worldPlace} from "./society-world.ts";
import {createTasks} from "./society-tasks.ts";
import {useThing} from "./society-use.ts";
import {walkIntoRoom} from "./society-home-walk.ts";
import type {WorldView,AgentMindSpec} from "./society-bodies.ts";
import type {TaskRecording} from "./society-task-changes.ts";

function fixture(legacy=false) {
  const place=worldPlace({id:"flat",name:"Flat",kind:"home"});
  const view:WorldView={places:[place],minute:500,time:"08:20",tick:0,simTimeSec:30000,simSecondsPerTick:1,
    where:()=>({place:"flat",moving:false})};
  const agent:AgentMindSpec={id:"alex",name:"Alex",home:"flat",body:"mechanical",rules:"deterministic",voice:false,
    items:[{id:"b",kind:"tool",label:"paperback book",count:1}]};
  const posted:(Parameters<NonNullable<TaskRecording["onTaskSignal"]>>[0]|{kind:"spot"})[]=[];
  const w=createWorld({places:[place],agents:[agent],seed:"test",view,wake(){},onTaskSignal:e=>posted.push(e),...(legacy && {recordedRules:10})});
  w.settle(new Map());
  w.of(agent.id).spot="living room";
  const tasks=createTasks(w);
  const time=(tick:number)=>{
    view.tick=tick; view.simTimeSec=30000+tick;
    w.clock(tick);
    tasks.advance(w.seconds());
  };
  const walk=(to:"kitchen"|"living room")=>walkIntoRoom({world:w,acted(){},wake(){},interruptTask:tasks.interrupt,
    onSpot(){posted.push({kind:"spot"});}},agent.id,place,to);
  const use=(thing="book",action="read")=>useThing(w,agent.id,thing,action,()=>{},{checkHomeAction:tasks.occupied,
    onHomeAction:t=>tasks.start({...t,startedSec:w.seconds()})});
  return {w,time,walk,tasks,use,posted,changes:()=>w.record.filter(e=>e.kind==="task-change")};
}
test("a resumed task keeps its first id across multiple segments and posts the same evidence before the new act",()=>{
  const m=fixture();
  m.use("book","read for 5 min");
  const first=m.tasks.current("alex")!.taskId;
  m.time(70);
  m.walk("kitchen");
  expect(m.posted.map(e=>e.kind)).toEqual(["task-change","home-action","spot"]);
  m.time(90);
  m.walk("living room");
  m.time(100);
  m.use();
  const second=m.tasks.current("alex")!.taskId;
  m.time(140);
  m.tasks.interrupt("alex","paused to listen");
  m.time(180);
  m.use();
  const third=m.tasks.current("alex")!.taskId;
  expect(new Set([first,second,third]).size).toBe(3);
  const rows=m.changes();
  expect(rows.map(e=>[e.tick,e.status,e.taskId,e.segmentId,e.remainingSec])).toEqual([
    [70,"paused",first,first,230],[100,"resumed",first,second,230],
    [140,"paused",first,second,190],[180,"resumed",first,third,190],
  ]);
  expect(m.posted.filter(e=>e.kind==="task-change")).toEqual(rows);
  for (const [i,e] of m.posted.entries()) if (e.kind==="task-change") {
    expect(m.posted[i+1]).toMatchObject({kind:"home-action",taskId:e.segmentId,durationSec:e.status==="resumed"?e.remainingSec:0});
    expect(e.atSec).toBe(30000+e.tick);
    expect(e.reason).toBeTruthy();
  }
  m.time(370);
  expect(m.changes()).toHaveLength(4);
});
test("an abandoned session drops only once, on expiry or an explicit replacement",()=>{
  for (const replace of [false,true]) {
    const m=fixture();
    m.use("book","read for 5 min");
    m.time(20);
    m.tasks.interrupt("alex","left");
    if (replace) {m.time(35);m.use("book","read for 15 min");}
    m.time(1821);m.time(1950);
    expect(m.changes().map(e=>[e.tick,e.status])).toEqual([[20,"paused"],[replace?35:1821,"dropped"]]);
    expect(m.posted.at(-1)).toMatchObject({kind:"home-action",durationSec:0});
  }
});
test("a nonresumable stop drops, a recording made before task changes has no new evidence",()=>{
  for (const legacy of [false,true]) {
    const m=fixture(legacy);
    m.walk("kitchen");m.time(12);
    m.use("kettle","make tea");
    m.time(27);m.tasks.interrupt("alex","changed plans");
    expect(m.changes().map(e=>e.status)).toEqual(legacy?[]:["dropped"]);
    expect(m.posted.filter(e=>e.kind==="task-change")).toEqual(m.changes());
  }
});
