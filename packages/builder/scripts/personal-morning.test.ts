import { createWorld, worldPlace } from "./society-world.ts";
import { openStations } from "./society-open-work.ts";
import { walkStaff } from "./society-staff-access.ts";
import { STAFF_ROOM } from "./society-staff-room.ts";
import { flat } from "./personal-flat-fixture.ts";
import { expect, it } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";
import { checkpoint, sections } from "./personal-checkpoint.ts";
import { collectMorning, readMorning, restoreMorning, sealMorning, settleMorning } from "./personal-morning.ts";
import { rulesOf } from "./society-rules.ts";
import type { SocietyEvent } from "./society-events.ts";

const key = { format:"morning-1" as const, seed:"seed", startMinute:480, rule:48, scene:"flat", input:"original" };

it("keeps personal clocks, pending replies and time without sharing the old collections",()=>{
  let last=-Infinity;
  const replies=new Map([["book",234]]), people=new Set(["Ada"]), seen=["garden"];
  const saved=sections({actor:checkpoint({replies,people,seen},()=>({last}),state=>{last=state.last;})});
  const data=saved.save();
  last=0;
  replies.clear(); people.clear(); seen.splice(0);
  saved.load(data);
  expect(last).toBe(-Infinity);
  expect(replies.get("book")).toBe(234);
  expect([...people]).toEqual(["Ada"]);
  expect(seen).toEqual(["garden"]);
  expect(saved.save()).toBe(data);
});

it("rejects a damaged clock and ignores a different scene, seed, time, person or version",()=>{
  const saved=sealMorning(key,[]);
  expect(readMorning(saved,key,[])).toEqual(saved);
  for (const change of [{input:"edited"},{scene:"other"},{seed:"new"},{startMinute:481},{rule:34}])
    expect(readMorning(saved,{...key,...change},[])).toBeUndefined();
  expect(()=>readMorning(saved,key,[{id:"extra"}])).toThrow("Damaged");
  expect(()=>readMorning({...saved,checksum:"bad"},key,[])).toThrow("Damaged");
  expect(rulesOf(34)).toMatchObject({opening:true,burn:false});
  expect(rulesOf(48)).toMatchObject({opening:false,burn:true,history:false});
});

it("continues only work that fits, with its true onset, and keeps the clocks even when work is impossible",()=>{
  const id="lucia", {world}=setup();
  const clock=checkpoint({},()=>({}),()=>{}), clocks=new Map([[id,clock]]);
  world.of(id).spot="bathroom";
  world.of(id).finished=new Map([["wash face",27100]]);
  const startedSec=world.seconds()-20;
  world.activeTasks.set(id,{agent:id,place:"flat",room:"bathroom",action:"brush teeth",prop:"sink",taskId:"a",startedSec,durationSec:100});
  const data=sealMorning(key,collectMorning(world,clocks,()=>undefined,()=>undefined));
  for (const compatible of [true,false]) {
    const target=setup().world, events:SocietyEvent[]=[];
    const post=(e:SocietyEvent)=>{events.push(e);};
    if(!compatible) target.of(id).spot="kitchen";
    settleMorning(target,data,()=>{},post);
    restoreMorning(target,clocks,data,()=>{},post);
    expect(target.of(id).finished?.get("wash face")).toBe(27100);
    expect(target.record.some(e=>e.kind==="used")).toBe(false);
    expect(target.activeTasks.has(id)).toBe(compatible);
    if(!compatible){
      expect(target.record.filter(e=>e.kind==="task_end")).toMatchObject([{status:"interrupted",reason:"left the room",startedSec}]);
      expect(target.record.filter(e=>e.kind==="task-change")).toMatchObject([{status:"dropped",reason:"left the room"}]);
    } else {
      expect(target.activeTasks.get(id)?.startedSec).toBe(startedSec);
      expect(events.find(e=>e.kind==="home-action")).toMatchObject({durationSec:80,elapsedSec:20});
    }
  }
});

it("returns to the authored station after a break and continues there after the cut",()=>{
  const id="platemaker", name="Glaze inspection bench";
  function atWork(){
    const a=flat({}).agents[0]!;
    const place=worldPlace({id:"pottery",name:"Studio",kind:"work",bundles:[{bundle:"room-with-rules",params:{spots:[name]}}]});
    const w=createWorld({agents:[{...a,id,home:place.id}],places:[place],seed:"studio",
      view:{places:[place],minute:480,time:"08:00",where:()=>({place:place.id,moving:false})},wake(){}});
    w.settle(new Map());
    return w;
  }
  const before=atWork(),after=atWork();
  function arrive(){
    const walk=before.roomWalks.get(id);
    if(typeof walk!=="object")throw new Error("expected a walk to the station or staff room");
    walk.settle(false);
  }
  expect(openStations(before,id)).toEqual([name]);
  walkStaff(before,id,STAFF_ROOM,()=>{});
  arrive();
  expect(before.staffRooms.visits.get(id)?.from).toBe(name);
  walkStaff(before,id,name,()=>{});
  arrive();
  expect(openStations(before,id)).toEqual([name]);
  const clocks=new Map([[id,checkpoint({},()=>({}),()=>{})]]);
  before.activeTasks.set(id,{agent:id,place:"pottery",room:"",action:"smooth the clay",prop:name,open:true,taskId:"a",startedSec:before.seconds()-20,durationSec:100});
  const data=sealMorning(key,collectMorning(before,clocks,()=>undefined,()=>undefined));
  restoreMorning(after,clocks,data,()=>{},()=>{});
  expect(after.activeTasks.get(id)).toMatchObject({prop:name,action:"smooth the clay"});
});

it("moves just the tool in use once, leaves other stock alone and respects another owner",()=>{
  const prior=flat({},{},true),w=prior.world;
  const tool={id:"placed/flat/0",kind:"tool" as const,label:"colored pencils",count:1};
  const book={id:"own",kind:"goods" as const,label:"drawing book",count:1};
  w.of("ana").items.push(tool,book);
  w.activeTasks.set("ana",{agent:"ana",place:"flat",room:"kitchen",action:"draw",prop:"pencils",toolId:tool.id,materialId:book.id,taskId:"a",startedSec:w.seconds()-20,durationSec:100});
  const data=sealMorning({...key,startMinute:540},collectMorning(w,prior.runtime.clocks,()=>undefined,()=>undefined));
  for(const owner of ["stock","ben","incompatible"]){
    const target=flat({},{},true),scene=target.world;
    if(owner!=="incompatible")scene.of("ana").items.push(book);
    const stock={openingItem:tool.id,place:"flat",spot:"fridge",item:tool};
    const spare={...tool,id:"placed/flat/1"};
    scene.left.push({...stock,openingItem:spare.id,item:spare});
    if(owner==="ben")scene.of("ben").items.push(tool);
    else scene.left.push(stock);
    restoreMorning(scene,target.runtime.clocks,data,()=>{},()=>{});
    const things=[...scene.left.map(e=>e.item),...scene.of("ana").items,...scene.of("ben").items];
    expect(things.filter(i=>i.id===tool.id)).toHaveLength(1);
    expect(scene.left.some(e=>e.item.id===spare.id)).toBe(true);
    expect(scene.of("ana").items.some(i=>i.id===tool.id)).toBe(owner==="stock");
    expect(scene.activeTasks.has("ana")).toBe(owner==="stock");
    if(owner==="stock")expect(scene.record.find(e=>e.kind==="task-continuing")).toMatchObject({moved:[{itemId:tool.id,spot:"fridge"}]});
    if(owner==="ben")expect(scene.of("ben").items).toContain(tool);
    if(owner==="incompatible")expect(scene.left).toContain(stock);
  }
});

it("keeps a serving at the table until the remaining time ends and leaves one dirty plate",()=>{
  const prior=flat({},{},true),w=prior.world;
  w.activeTasks.set("ana",{agent:"ana",place:"flat",room:"kitchen",action:"eat",prop:"table",taskId:"food",startedSec:w.seconds()-80,durationSec:100,portionSec:100});
  const data=sealMorning({...key,startMinute:540},collectMorning(w,prior.runtime.clocks,()=>undefined,()=>undefined));
  const target=flat({},{},true),scene=target.world;
  restoreMorning(scene,target.runtime.clocks,data,()=>{},()=>{});
  expect(scene.record.find(e=>e.kind==="task-continuing")).toMatchObject({remainingSec:20,serving:{portionSec:100}});
  expect(scene.record.some(e=>e.kind==="used")).toBe(false);
  expect(target.tasks.advance(scene.seconds()+19)).toEqual([]);
  expect(target.tasks.advance(scene.seconds()+20)).toEqual(["ana"]);
  expect(target.tasks.advance(scene.seconds()+21)).toEqual([]);
  expect(scene.record.filter(e=>e.kind==="dish-left")).toHaveLength(1);
});
