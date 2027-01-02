import { expect,test } from "vitest";
import { personalMemory } from "./personal-facts.ts";
import { personalChoice, type Option } from "./personal-choice.ts";
import { flat,tool } from "./personal-flat-fixture.ts";

function home() {
  const m=flat({items:[tool("paperback book")],goal:"Read a novel."},{},true);
  function time(t:number) {
    m.view.tick=t;
    m.view.simTimeSec=32400+t;
    m.world.clock(t);
    m.tasks.advance(m.world.seconds());
  }
  return {...m,time};
}

test.each([["living room","clear"],["bedroom","muffled"],["bathroom","muffled"]])(
  "a finished kettle in the kitchen carries to the %s",async(room,level)=>{
    const m=home(),w=m.world;
    w.of("ana").spot=room!;
    await m.act("ben","use",{thing:"kettle",action:"make tea"});
    m.time(74);
    expect(w.kitchen.heard.size).toBe(0);
    m.time(75);
    expect(w.kitchen.heard.get("ana")?.strength).toBe(level);
    expect(w.record.find(e=>e.kind==="kettle-heard" && e.agent==="ana")).toMatchObject({wake:false});
    expect(w.kitchen.heard.get("ben")?.strength).toBe("clear");
    expect(w.homeProps.cups("flat")).toBe(4);
    m.time(95);
    expect(w.record.filter(e=>e.kind==="kettle-click")).toHaveLength(1);
    expect(JSON.stringify(w.kitchen.heard.get("ana"))).not.toContain("tea");
  });
test("a click reaches the next observation briefly without scheduling a wake for everyone",async()=>{
  const m=home(),w=m.world;
  w.of("ana").spot="bedroom";
  const notes=()=>w.wakeInput("ana",{reach:[],posts:[],messages:0}).news.notes;
  await m.act("ben","use",{thing:"kettle",action:"make tea"});
  m.time(75);
  expect(w.of("ana").notes).toEqual([]);
  expect(notes()).toContain("A muffled click from the kitchen.");
  m.time(100);
  expect(notes()).toEqual([]);
});
test("no receipt outside the apartment, on pouring, or after a rewind",async()=>{
  const m=home(),w=m.world;
  w.of("ana").outside=true;
  await m.act("ben","use",{thing:"kettle",action:"make tea"});
  m.time(75);
  expect(w.kitchen.heard.has("ana")).toBe(false);
  await m.act("ben","use",{thing:"kettle",action:"pour cup"});
  m.time(95);
  expect(w.record.filter(e=>e.kind==="kettle-click")).toHaveLength(1);
  m.time(0);
  expect(w.kitchen.heard.size).toBe(0);
});
test("walking away leaves the kettle occupied until it switches off once",async()=>{
  const m=home(),w=m.world;
  await m.act("ana","use",{thing:"kettle",action:"make tea"});
  m.time(9);
  await m.act("ana","go",{to:"living room"});
  expect(w.kitchen.heating.has("flat")).toBe(true);
  expect(w.targets("ben").dependent?.["use.action"]?.options.kettle).toBeUndefined();
  await m.act("ben","use",{thing:"kettle",action:"make coffee"});
  expect(w.record.filter(e=>e.kind==="verb").at(-1)?.ok).toBe(false);
  m.time(74);
  expect(w.homeProps.cups("flat")).toBe(0);
  m.time(75);
  expect(w.homeProps.drink("flat")).toBe("tea");
  expect(w.kitchen.heating.size).toBe(0);
  expect(w.record.filter(e=>e.kind==="kettle-click")).toHaveLength(1);
});
test("an interrupted drink plan can bring the listener back, no drink plan leaves the reader in peace",async()=>{
  async function choose(wanted:boolean) {
    const m=home(),w=m.world,person=m.agents[0]!;
    const memory=personalMemory(person,"small",true);
    w.of("ana").spot="living room";
    const intended:Option={verb:"go",params:{to:"kitchen"},goal:"drink",drive:"comfort",finish:false};
    if (wanted) memory.remember(w,m.view,intended,w.seconds(),undefined,false,150);
    await m.act("ana","use",{thing:"book",action:"read for 5 min"});
    await m.act("ben","use",{thing:"kettle",action:"make tea"});
    m.time(79);
    const f=memory.observe(w,m.view,undefined);
    expect(memory.observe(w,m.view,undefined).kitchenCue).toBeUndefined();
    return personalChoice(f,3,{mode:"plain",expression:"personal"}).chosen.option;
  }
  expect(await choose(true)).toMatchObject({goal:"pour",params:{to:"kitchen"}});
  expect((await choose(false)).goal).toBe("pause");
});
test("an intention to pour follows the walk only if a real serving is available",()=>{
  function atKettle(empty:boolean) {
    const m=home(),w=m.world,person=m.agents[0]!;
    const memory=personalMemory({...person,story:"I drink tea."},"small",true);
    const intended:Option={verb:"go",params:{to:"kitchen"},goal:"pour",drive:"comfort",finish:false};
    memory.remember(w,m.view,intended,w.seconds(),undefined,false,150);
    m.time(10);
    if (!empty) w.homeProps.record("flat","kettle","make tea","Ben",w.homeMinute());
    const f=memory.observe(w,m.view,undefined);
    return personalChoice(f,3,{mode:"plain",expression:"personal"}).chosen;
  }
  expect(atKettle(false).option.params.action).toBe("pour cup");
  expect(atKettle(false).reasons.some(r=>r.fact==="intention")).toBe(true);
  expect(atKettle(true).option.params.action).not.toBe("pour cup");
});
test("returning to a paused pastime can finish its last minute even when a fresh session has lost appeal",async()=>{
  const m=home(),w=m.world;
  w.of("ana").spot="living room";
  const memory=personalMemory({...m.agents[0]!,goal:""},"small",true);
  const reading:Option={verb:"use",params:{action:"read",thing:"book"},goal:"read",drive:"curiosity",finish:true,
    session:{action:"read",durationSec:300,elapsedSec:0}};
  await m.act("ana","use",{thing:"book",action:"read for 5 min"});
  memory.remember(w,m.view,reading,w.seconds(),undefined,true,150);
  m.time(242);
  m.tasks.interrupt("ana","left the room");
  w.of("ana").spot="kitchen";
  const back=memory.observe(w,m.view,undefined).legal.find(o=>o.verb==="go" && o.motive==="resume my read")!;
  expect(back).toBeDefined();
  memory.remember(w,m.view,back,w.seconds(),undefined,false,150);
  w.of("ana").spot="living room";
  m.time(252);
  const f=memory.observe(w,m.view,undefined);
  expect(personalChoice(f,3,{mode:"plain",expression:"personal"}).chosen.option).toMatchObject({goal:"read",requiresSec:58});
});
