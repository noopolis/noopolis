import { expect, test } from "vitest";
import type { Item } from "@noopolis/model";
import { flat } from "./personal-flat-fixture.ts";
import { readMorning, sealMorning } from "./personal-morning.ts";
import { createWorld, worldPlace } from "./society-world.ts";
import { trackPortable, type PortableMove } from "./society-portable-morning.ts";
import { firstHour, morningOf } from "./society-morning-run.ts";
import type { SocietyOptions } from "./society-options.ts";

const item = (id:string,label:string,more:Partial<Item>={}):Item=>({id,label,count:1,kind:"tool",...more});
const kit=[item("sc","scissors"),item("key","key"),item("cap","cotton mask"),item("spare","small bag")];
function open(moves?:PortableMove[]) {
  const {agents,view}=flat({items:kit});
  const place=worldPlace({id:"flat",kind:"home",name:"Flat",bundles:[
    {bundle:"room-with-rules"},{bundle:"household-items",params:{fridge:["colored pencils"]}}]});
  const w=createWorld({agents,view,places:[place],seed:"test",wake(){},...(moves && {morningMoves:moves})});
  w.settle(new Map());
  return w;
}

test("a loan, an unused tool and a deposit open in their last positions once, even without active work",()=>{
  const before=open(), moved=trackPortable(before);
  const a=before.of("ana"), b=before.of("ben");
  const pencil=before.left.find(e=>e.item.label==="colored pencils")!;
  expect(pencil.spot).toBe("fridge");
  before.left=before.left.filter(e=>e!==pencil);
  a.items.push(pencil.item);
  const scissors=a.items.shift()!, key=a.items.shift()!;
  b.items.push(scissors);
  before.left.push({place:"flat",spot:"desk",transferId:"earlier",item:key});
  before.offers.push({from:"ana",to:"ben",minute:539,place:"flat",item:a.items[0]!});
  expect(before.activeTasks.size).toBe(0);
  const moves=moved();
  expect(moves).toHaveLength(3);
  const after=open(JSON.parse(JSON.stringify(moves)));
  expect(after.of("ben").items.map(i=>i.id)).toEqual(["sc"]);
  expect(after.of("ana").items.map(i=>i.id)).toEqual(["cap","spare",pencil.item.id]);
  expect(after.offers).toHaveLength(0);
  expect(after.left.find(e=>e.item.id==="key")).toMatchObject({place:"flat",spot:"desk",openingItem:"key"});
  const inventory=after.record.filter(e=>e.kind==="portable-stock");
  expect(inventory).toHaveLength(1);
  const stock=inventory[0]!.items as {id:string}[];
  expect(stock.filter(i=>i.id==="sc")).toEqual([{id:"sc",owner:"ben",item:"scissors"}]);
  expect(stock.filter(i=>i.id===pencil.item.id)).toEqual([{id:pencil.item.id,owner:"ana",item:"colored pencils"}]);
  expect(stock.filter(i=>i.id==="key")).toEqual([{id:"key",place:"flat",spot:"desk",item:"key"}]);
  expect(after.record.some(e=>e.kind==="take" || e.kind==="hand")).toBe(false);
  expect(()=>open([...moves,...moves])).toThrow("Invalid portable item");
  const original=open();
  expect(original.of("ana").items).toEqual(kit);
  expect(original.left.find(e=>e.item.id===pencil.item.id)?.spot).toBe("fridge");
});

test("stock, food, cash, new purchases and ambiguous copies cannot create morning transfers",()=>{
  const w=open(), a=w.of("ana"), b=w.of("ben");
  const extra=[item("food","bread",{kind:"goods"}),item("drink","tea",{use:"drink"}),item("money","cash",{kind:"money"}),
    item("dupe","bag"),item("dupe","bag"),item("batch","boxes",{count:4}),item("parcel","soap",{delivery:{agent:"ana",name:"Ana"}})];
  a.items.push(...extra);
  const changes=trackPortable(w);
  b.items.push(...a.items.splice(kit.length),item("purchase","pen"));
  expect(changes()).toEqual([]);
});

test("the checksum includes the new positions",()=>{
  const key={format:"morning-1" as const,seed:"test",startMinute:600,scene:"flat",input:"test",rule:48};
  const m=sealMorning(key,[],[{id:"sc",from:{owner:"ana"},to:{owner:"ben"}}]);
  expect(readMorning(m,key,[])).toEqual(m);
  expect(()=>readMorning({...m,moves:[]},key,[])).toThrow("Damaged");
});

test("at the first waking hour there is no earlier state to load",async()=>{
  const {agents}=flat({});
  const options={seed:"test",agents,mindConfig:{personal:{expression:"personal"}}} as SocietyOptions;
  options.morning={project:{} as never,startMinute:firstHour(options),read:async()=>{throw Error("read");}};
  expect(await morningOf(options,async()=>{throw Error("ran");})).toBeUndefined();
});
