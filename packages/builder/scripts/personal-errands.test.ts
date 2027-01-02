import { expect,test } from "vitest";
import { personalMemory } from "./personal-facts.ts";
import { personalChoice } from "./personal-choice.ts";
import { shopFixture } from "./society-shop-fixture.ts";
import { groceryList } from "./personal-errands.ts";

function shopper(goal:string,withVisit=false) {
  const m=shopFixture([],undefined,true),{world:w,view}=m,id="lucia";
  const spec={...m.agents[0]!,goal,day:[{at:470,to:"dia-market"},{at:560,to:"home-vega"},...(withVisit?[{at:580,to:"home-rosa"}]:[])]};
  const memory=personalMemory(spec,"market",true);
  const observe=()=>memory.observe(w,view,undefined);
  const choose=()=>personalChoice(observe(),5,{mode:"plain",expression:"personal"}).chosen.option;
  async function step() {
    const o=choose(),t=w.seconds();
    await m.call(id,o.verb,o.params);
    const v=w.record.findLast(e=>e.kind==="verb" && e.agent===id);
    expect(v?.ok,JSON.stringify([o,v?.result])).toBe(true);
    memory.remember(w,view,o,t,undefined,w.activeTasks.has(id),150);
    m.elapse(w.activeTasks.get(id)?.durationSec ?? 12);
    return o;
  }
  async function buy() {
    for(let i=0;i<12;i++) if ((await step()).params.thing==="checkout till") return;
    throw Error("shopping failed "+JSON.stringify(observe()));
  }
  function arrive(place:string,room:string) {
    m.where.lucia={place,moving:false};
    w.of(id).spot=room;
    m.elapse(80);
  }
  return {...m,observe,choose,buy,step,arrive};
}

test("a list keeps the recipient with the right groceries",()=>{
  expect(groceryList("Buy milk and bread for Vera, flour for Jo. Avoid eggs.")).toEqual([
    {food:"milk",forName:"Vera"},{food:"bread",forName:"Vera"},{food:"flour",forName:"Jo"}]);
});
test("the shopper sees stock and price only on arrival",async()=>{
  const {world,observe,step}=shopper("Buy milk.");
  const a=observe();
  const floor=world.shopFloor(world.placeOf("lucia"))!;
  for(const item of floor.sections.find(s=>s.id==="dairy")!.items) item.stock=0;
  expect(observe()).toEqual(a);
  expect((await step()).params.to).toBe("dairy cold case");
  expect((await step()).params.action).toBe("search the shelves");
  const b=observe();
  expect(b.errand?.unavailable).toContain("milk");
  expect(b.legal.some(o=>o.goal==="basket")).toBe(false);
});
test("the physical basket becomes owned food after payment, then a kitchen task",async()=>{
  const m=shopper("Buy bread and milk.");
  await m.buy();
  const w=m.world;
  expect(w.of("lucia").items.filter(i=>i.kind==="goods").map(i=>i.label)).toEqual(expect.arrayContaining(["fresh bread","Día house milk"]));
  expect(w.record.some(e=>e.kind==="bank" && e.sum===139)).toBe(true);
  expect(w.shopFloor(w.placeOf("lucia"))!.baskets.get("lucia")).toBeUndefined();
  m.arrive("home-vega","living room");
  expect(m.choose().params.to).toBe("kitchen");
  m.arrive("home-vega","kitchen");
  expect(m.choose().params.action).toBe("unpack groceries");
});
test("a delivery survives an intervening stop at home and uses a real handoff",async()=>{
  const m=shopper("Buy milk for Rosa.",true),w=m.world;
  await m.buy();
  m.arrive("home-vega","kitchen");
  expect(m.observe().legal.some(o=>o.goal==="unpack")).toBe(false);
  m.where.rosa={place:"home-rosa",moving:false};
  w.of("rosa").spot="kitchen";
  m.arrive("home-rosa","kitchen");
  expect((await m.step()).goal).toBe("deliver");
  expect(w.offers).toHaveLength(1);
  await m.call("rosa","take",{item:"Día house milk"});
  expect(w.of("rosa").items.some(i=>i.label==="Día house milk")).toBe(true);
  expect(w.of("lucia").items.some(i=>i.label==="Día house milk")).toBe(false);
});
test("a failed payment leaves the basket unpaid and gives a reason to return the goods",async()=>{
  const m=shopper("Buy milk.");
  m.world.accounts.get("lucia")!.balance=0;
  let o=m.choose();
  for (let i=0;i<8 && o.params.thing!=="checkout till";i++) {
    await m.step();
    o=m.choose();
  }
  expect(o.params.thing).toBe("checkout till");
  const w=m.world,customer=personalMemory({...m.agents[0]!,goal:"Buy milk."},"market",true);
  const result=await m.call("lucia",o.verb,o.params);
  customer.remember(w,m.view,o,w.seconds(),result,false,150);
  m.elapse(3);
  const remaining=customer.observe(w,m.view,undefined);
  expect(remaining.errand?.paid).toBe(false);
  expect(remaining.legal.some(p=>p.goal==="return basket")).toBe(true);
});
test("an inspection needs a reason before returning to the same aisle",()=>{
  const {world:w,view,agents}=shopFixture();
  const clerk=personalMemory(agents[1]!,"market",true);
  const me=w.of("nico");
  me.spot="checkout";
  const observe=()=>clerk.observe(w,view,undefined);
  const dairy=observe().legal.find(o=>o.params.to==="dairy cold case")!;
  expect(dairy).toBeDefined();
  clerk.remember(w,view,dairy,w.seconds()-1000,undefined,false,120);
  expect(observe().legal.some(o=>o.params.to==="dairy cold case")).toBe(false);
  me.tillNotices=[{payment:"1",notice:"Customer paid $54 in cash for Día house milk"}];
  expect(observe().legal.find(o=>o.params.to==="dairy cold case")?.motive).toBe("an item sold at my till");
});

test("time follows sections, visible alternatives and packs without charging twice",async()=>{
  async function visit(goal:string) {
    const m=shopper(goal);
    await m.buy();
    const log=m.world.record;
    expect(log.filter(e=>e.kind==="bank")).toHaveLength(1);
    const periods=log.filter(e=>e.kind==="used" && e.taskId && (e.thing==="basket" || e.thing==="shelf"));
    for (const e of periods) {
      const completed=log.find(x=>x.kind==="task_end" && x.taskId===e.taskId);
      expect(completed?.status).toBe("completed");
      expect(Number(completed?.tick)-Number(e.tick)).toBe(Number(e.durationSec));
    }
    return periods.map(e=>({action:e.action,seconds:Number(e.durationSec)}));
  }
  const one=await visit("Buy milk."), two=await visit("Buy milk and bread.");
  expect(one).toEqual(await visit("Buy milk."));
  expect(one.map(e=>e.action)).toEqual(["search the shelves","compare milk labels","unload the basket"]);
  expect(two.filter(e=>e.action==="search the shelves")).toHaveLength(2);
  expect(two.at(-1)!.seconds).toBeGreaterThan(one.at(-1)!.seconds);
  expect(two.reduce((n,e)=>n+e.seconds,0)).toBeGreaterThan(one.reduce((n,e)=>n+e.seconds,0));
});

test("an interrupted shelf search neither picks nor clears the need to look",async()=>{
  const m=shopper("Buy milk.");
  await m.step();
  const o=m.choose();
  expect(o.params.action).toBe("search the shelves");
  const w=m.world, floor=w.shopFloor(w.placeOf("lucia"))!;
  await m.call("lucia",o.verb,o.params);
  m.elapse(2);
  m.autonomy.tasks.interrupt("lucia","stopped to listen");
  expect(m.choose().params.action).toBe("search the shelves");
  expect(floor.baskets.has("lucia")).toBe(false);
  expect(w.record.some(e=>e.kind==="bank")).toBe(false);
  expect(w.record.find(e=>e.kind==="task_end")?.status).toBe("interrupted");
});
