import { expect,test } from "vitest";
import { createWorld, worldPlace } from "./society-world.ts";
import { setup } from "./society-autonomy-fixture.ts";
import { broughtFromHome } from "./society-packed.ts";
import { errands } from "./personal-errands.ts";
import { createTasks } from "./society-tasks.ts";
import { useThing } from "./society-use.ts";
import { payBasketAtTill, pickShelfItem } from "./society-shop-browse.ts";
import type { Option, PersonalFacts } from "./personal-types.ts";

function day() {
  const {agents,view,where}=setup();
  const worker=agents.find(a=>a.id==="nico")!;
  worker.home="post";
  worker.items=[{id:"bills",label:"cash",count:90,kind:"money"}];
  where.nico!.place="post";
  const post=worldPlace({id:"post",name:"Workshop",kind:"work",bundles:[{bundle:"room-with-rules",params:{spots:["bench"]}}]});
  const shop=worldPlace({id:"shop",name:"Market",kind:"shop"});
  const home=worldPlace({id:"flat",name:"Flat",kind:"home"});
  const w=createWorld({agents,places:[post,shop,home],view,seed:"small",wake(){}});
  w.settle(new Map());
  w.of("nico").spot="bench";
  return {w,worker,where,view,shop,agents};
}

test("one opening meal from an unseen kitchen, never a new bag on a scene cut",()=>{
  const {w,worker,agents}=day();
  const present=agents.find(a=>a.home==="flat")!;
  broughtFromHome(w,present);
  broughtFromHome(w,worker);
  const items=w.of(worker.id).items;
  expect(items.find(i=>i.use==="eat")).toMatchObject({count:1,id:"lunch-nico"});
  w.of(worker.id).items=items.filter(i=>i.use!=="eat");
  broughtFromHome(w,worker);
  expect(w.of(worker.id).items.every(i=>i.use!=="eat")).toBe(true);
  expect(w.record.filter(e=>e.kind==="packed-meal")).toHaveLength(1);
  const scene=day();
  scene.w.log("personal-morning",{});
  broughtFromHome(scene.w,scene.worker);
  expect(scene.w.of("nico").items.some(i=>i.use==="eat")).toBe(false);
});

test("duty and hunger decide the trip, the paid item alone can be eaten back at the post",()=>{
  const {w,worker,where,shop,view}=day(), e=errands(worker,"coffee",()=>.5);
  const meal={appetite:true,full:false,portions:0} satisfies PersonalFacts["meal"];
  function choices(hunger:number) {
    const legal:Option[]=[];
    e.options(w,view,w.targets("nico"),legal,o=>{legal.push(o);},undefined,()=>false,meal,hunger);
    return legal;
  }
  expect(choices(.15)).toHaveLength(0);
  where.lucia!.place="post"; w.of("lucia").spot="bench";
  expect(choices(.9)).toHaveLength(0);
  where.lucia!.place="flat";
  const start=choices(.9).find(o=>o.goal==="food break")!;
  expect(start.params.to).toBe("Market");
  e.remember(start,w.seconds());
  where.nico!.place="shop";
  const floor=w.shopFloor(shop)!;
  const section=floor.sections.find(s=>s.id==="bakery")!;
  expect(pickShelfItem(floor,"nico",section,"water crackers",780).ok).toBe(true);
  expect(w.of("nico").items.some(i=>i.use==="eat")).toBe(false);
  w.of("nico").spot="checkout";
  expect(payBasketAtTill(w,"nico",shop,floor,"cash",()=>{})).toContain("Paid");
  const food=w.of("nico").items.find(i=>i.use==="eat")!;
  expect(food.label).toBe("water crackers");
  expect(w.of("nico").items.find(i=>i.id==="bills")?.count).toBe(45);
  where.nico!.place="post";w.of("nico").spot="bench";
  const tasks=createTasks(w);
  useThing(w,"nico",food.label,"eat",()=>{},{onHomeAction(t){tasks.start({...t,startedSec:w.seconds()});}});
  const eating=tasks.current("nico")!;
  expect(eating.toolId).toBe(food.id);
  tasks.advance(w.seconds()+eating.durationSec);
  expect(w.of("nico").items.some(i=>i.id===food.id)).toBe(false);
});

test("the previous paid meal affects a new shopping list and the same trip replays",()=>{
  const {w,worker,where,view}=day(), e=errands(worker,"coffee",()=>.5);
  const meal={appetite:true,full:false,portions:0};
  const go:Option={verb:"go",params:{to:"Market"},drive:"hunger",finish:false,goal:"food break"};
  e.remember({verb:"use",goal:"eat",drive:"hunger",params:{thing:"fresh bread",action:"eat"},finish:true},2000);
  e.remember(go,3000);
  where.nico!.place="shop";
  w.of("nico").spot="entrance";
  const list=()=>e.options(w,view,w.targets("nico"),[],()=>{},undefined,()=>false,meal,.9)?.list;
  const saved=e.clock.save();
  expect(list()).toEqual([{food:"yogurt"}]);
  e.clock.load(saved);
  expect(list()).toEqual([{food:"yogurt"}]);
});
