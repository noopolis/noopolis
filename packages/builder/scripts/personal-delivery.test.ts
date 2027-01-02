import {expect,test} from "vitest";
import {flat} from "./personal-flat-fixture.ts";
import {personalMemory} from "./personal-facts.ts";
import {reachableOffers} from "./personal-answers.ts";

const bread={kind:"goods",id:"bread",label:"fresh bread",count:1} as const;
async function delivery(busy:boolean,prior=false) {
  const m=flat({}, {},true,prior ? 33 : undefined);
  const w=m.world;
  w.of("ana").spot=w.of("ben").spot="living room";
  if (busy) m.tasks.start({taskId:"stitch",place:"flat",room:"living room",agent:"ana",prop:"sewing table",action:"hem",durationSec:2400,startedSec:w.seconds()});
  w.addItem("ben",{...bread});
  await m.act("ben","hand",{item:bread.label,to:"@ana"});
  expect(w.offers).toHaveLength(1);
  return m;
}
test.each([true,false])("a delivery is a choice, and thanks follows actual receipt, busy=%s",async busy=>{
  const m=await delivery(busy),w=m.world;
  expect(w.of("ana").items.some(i=>i.id===bread.id)).toBe(false);
  expect(m.did("say")).toHaveLength(0);
  await m.pass(19);
  const take=w.record.find(e=>e.kind==="take");
  expect(take).toMatchObject({from:"ben",agent:"ana",item:bread.label,transferId:w.record.find(e=>e.kind==="hand")?.transferId});
  expect(w.of("ana").items.some(i=>i.label===bread.label)).toBe(true);
  expect(w.of("ben").items.some(i=>i.label===bread.label)).toBe(false);
  expect(w.offers).toHaveLength(0);
  const thanks=m.did().filter(e=>e.ok && /thanks|thank you|nod/i.test(JSON.stringify(e.params)));
  expect(thanks,JSON.stringify(m.did().map(e=>e.params))).toHaveLength(1);
  expect(Number(thanks[0]!.tick)).toBeGreaterThan(Number(take!.tick));
});
test("no reach, no hands or an older recording means no interruption",async()=>{
  const old=await delivery(true,true);
  await old.pass(19);
  expect(old.did("take")).toHaveLength(0);
  const m=await delivery(true), w=m.world;
  w.of("ben").spot="bedroom";
  expect(reachableOffers(w,"ana",true)).toEqual([]);
  w.of("ben").spot="living room";
  w.addItem("ana",{kind:"goods",id:"cups",label:"cup of tea",count:2,use:"drink"});
  expect(reachableOffers(w,"ana",true)).toEqual([]);
  await m.pass(19);
  expect(m.did("take")).toHaveLength(0);
  expect(m.did("say").some(e=>String(e.result).includes("Thanks"))).toBe(false);
});
test("a withdrawn parcel cannot prompt another hand every ninety seconds",async()=>{
  const m=flat({items:[{...bread,delivery:{name:"Ben",agent:"ben"}}]}, {},true);
  const mem=personalMemory(m.agents[0]!,"small",true);
  const w=m.world, offers=()=>mem.observe(w,m.view,undefined).legal.filter(o=>o.goal==="deliver");
  const o=offers()[0]!;
  expect(o?.target).toBe("ben");
  await m.act("ana",o.verb,o.params);
  expect(w.offers).toHaveLength(1);
  mem.remember(w,m.view,o,w.seconds(),undefined,false,150);
  w.offers=[];
  m.view.simTimeSec=w.seconds()+300;
  expect(offers()).toHaveLength(0);
  expect(w.of("ana").items.some(i=>i.id===bread.id)).toBe(true);
});
test("two parcels still need two separate reaches while the recipient is sewing",async()=>{
  const m=await delivery(true),w=m.world;
  await m.pass(2);
  w.addItem("ben",{id:"milk",kind:"goods",label:"Día house milk",count:1});
  await m.act("ben","hand",{item:"Día house milk",to:"@ana"});
  await m.pass(18);
  const receipts=w.record.filter(e=>e.kind==="take");
  expect(receipts.map(e=>e.item)).toEqual(["fresh bread","Día house milk"]);
  expect(new Set(receipts.map(e=>e.transferId)).size).toBe(2);
  expect(w.offers).toHaveLength(0);
  expect(m.refused()).toHaveLength(0);
});
