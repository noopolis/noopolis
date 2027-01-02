import {expect,test} from "vitest";
import {flat,tool} from "./personal-flat-fixture.ts";
import {personalMemory} from "./personal-facts.ts";
import {opening} from "./personal-opening.ts";

test("a private pause has a past, a future, and a reason to end sooner",()=>{
  const {world,view,agents}=flat({}, {},true,46);
  const f=personalMemory(agents[0]!,"small",true).observe(world,view,undefined);
  const start=opening(f,"small/ana");
  expect(start).toEqual(opening(f,"small/ana"));
  expect(start.freeSince).toBeLessThanOrEqual(f.now);
  expect(start.readyAt).toBeGreaterThan(f.now);
  expect(opening({...f,due:{goal:"visit",seconds:1}},"small/ana").readyAt).toBe(f.now+1);
  expect(new Set(Array.from({length:20},(_,i)=>opening(f,"seed/"+i).freeSince)).size).toBeGreaterThan(10);
});
test("the first instant cannot create an unfinished meal, a walk or a task without its tools",async()=>{
  const m=flat({goal:"Read a book."},{},true,46);
  m.world.of("ana").spot="living room";
  m.world.of("ben").spot="bedroom";
  await m.pass(1);
  expect(m.did()).toEqual([]);
  expect(m.world.record.some(e=>e.kind==="personal-opening" && typeof e.freeSince==="number")).toBe(true);
  await m.pass(260);
  expect(m.did().length).toBeGreaterThan(0);
  expect(m.world.record.some(e=>e.kind==="used" && e.elapsedSec)).toBe(false);
});
test("a room and book permit a real part-read book, and a call can cut short a free interval",async()=>{
  const m=flat({goal:"Read a book.",items:[tool("paperback book")]},{},true,46);
  const found=Array.from({length:30},(_,i)=>opening(personalMemory(m.agents[0]!,String(i),true).observe(m.world,m.view,undefined),"a")).flatMap(o=>o.ongoing ?? []);
  expect(found.length).toBeGreaterThan(0);
  expect(found.every(o=>o.goal==="read" && o.session!.elapsedSec>0)).toBe(true);
  const n=flat({},{},true,46);
  await n.pass(1);
  const start=n.world.record.find(e=>e.kind==="personal-opening")!;
  await n.act("ben","say",{text:"Ana, help!"});
  await n.pass(15);
  expect(n.did("say").length).toBeGreaterThan(0);
  expect(n.did("say")[0]!.tick).toBeLessThan(Number(start.readyAt)-32400);
});

test("the current rule invents no elapsed work or opening pause at the first wake",async()=>{
  const m=flat({goal:"Read a book.",items:[tool("paperback book")]},{},true);
  await m.pass(260);
  expect(m.did().length).toBeGreaterThan(0);
  expect(m.world.record.some(e=>e.kind==="personal-opening" || e.kind==="used" && e.elapsedSec)).toBe(false);
});
