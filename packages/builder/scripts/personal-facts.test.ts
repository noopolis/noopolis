import { expect, test } from "vitest";
import { personalMemory } from "./personal-facts.ts";
import { personalChoice, type Option } from "./personal-choice.ts";
import { wordings } from "./personal-speech.ts";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const person = (id: string, other: string): AgentMindSpec => ({
  id, name: id, body: "mechanical", rules: "deterministic", home: "flat", voice: false,
  knows: [other], traits: ["warm"], ties: [{ other, type: "Is partnered with", strength: 5 }],
});
function pair() {
  const a = person("Alex", "Sam"), b = person("Sam", "Alex");
  const places = [worldPlace({ id: "flat", name: "Home", kind: "home" })];
  const view: WorldView = { places, minute: 560, time: "09:20", tick: 0, where: () => ({ moving: false, place: "flat" }) };
  const w = createWorld({ seed: "two", agents: [a,b], places, view, wake() {} });
  w.settle(new Map());
  const hear = (speaker: string, to: string, text: string) =>
    w.of(to).heard.push({ band: "clear", line: "cue", called: true, speaker, text, who: speaker, place: "flat", minute: 560, read: false });
  return { a,b,w,view,hear };
}
test("a greeting between two people ends with a single reply across sixty seconds", () => {
  const { a, b, w, view, hear } = pair();
  const first = personalMemory(a, "two"), second = personalMemory(b, "two");
  const greeting: Option = { verb: "say", params: { to: "@sam" }, drive: "company", goal: "greet", finish: true,
    speech: { act: "greet", listener: b.id, topic: "hello" } };
  first.remember(w, view, greeting, w.seconds(), undefined, false, 150);
  hear(a.id,b.id,"Good morning.");
  let replies = 0;
  for (let t = 0; t < 60; t++) {
    view.tick = t; view.simTimeSec = 33600 + t;
    for (const [me, them, memory] of [[b,a,second],[a,b,first]] as const) {
      const facts = memory.observe(w, view, undefined);
      const o = personalChoice(facts,t,{ mode: "plain" }).chosen.option;
      if (!o.speech) continue;
      expect(o.speech.act).toBe("answer");
      memory.remember(w, view, o, facts.now, undefined, false, 150);
      hear(me.id, them.id, wordings(o.speech)[0]!);
      replies++;
    }
  }
  expect(replies).toBe(1);
});
test("only the holder can offer a requested tool, then the promise survives desk work", () => {
  const { a,b,w,view,hear } = pair();
  a.goal = "I need cardboard for the private craft project.";
  const borrower = personalMemory(a,"two"), lender = personalMemory(b,"two");
  const before = borrower.observe(w, view, undefined);
  w.addItem(b.id,{ id:"s",kind:"tool",label:"scissors",count:1 });
  const after = borrower.observe(w, view, undefined);
  expect(after).toEqual(before);
  expect(JSON.stringify(after)).not.toContain("private craft");
  const ask = after.legal.find(o => o.speech?.topic === "request")?.speech;
  expect(ask?.fact).toBe("scissors");
  w.activeTasks.set(b.id,{ taskId:"t", agent:b.id,place:"flat",room:"living room",prop:"desk",action:"use laptop",startedSec:w.seconds(),durationSec:300 });
  hear(a.id,b.id,wordings(ask!)[0]!);
  const choice = () => personalChoice(lender.observe(w,view,undefined),4,{ mode:"plain" }).chosen.option;
  const reply=choice();
  expect(reply.speech?.act).toBe("offer");
  lender.remember(w,view,reply,w.seconds(),undefined,true,150);
  expect(lender.oweItem(w.seconds())).toBe(true);
  expect(choice()).toMatchObject({ verb:"hand", params:{item:"scissors",to:"@alex"},basis:"request" });
});
test("an absent tool permits uncertainty, never a claim about a nearby person's supplies", () => {
  const { a,b,w,view,hear } = pair();
  const memory = personalMemory(b, "two", true);
  w.addItem(a.id, { id: "p", kind: "tool", label: "pencils", count: 1 });
  hear(a.id,b.id,"I want to draw. Can I have some pencils?");
  const answer = personalChoice(memory.observe(w, view, undefined), 4, { mode:"plain", expression:"personal" }).chosen.option.speech;
  expect(answer?.expression).toMatchObject({ reason:"missing", item:"pencils" });
  expect(wordings(answer!).every(s => /don't have|haven't got/.test(s))).toBe(true);
});
test("a direct request can be answered by giving the item before narrating it", () => {
  const { a,b,w,view,hear } = pair();
  const memory = personalMemory(b,"two",true);
  w.addItem(b.id,{ id:"s",kind:"tool",label:"scissors",count:1 });
  hear(a.id,b.id,"Can I borrow some scissors to cut some cardboard?");
  const facts = memory.observe(w,view,undefined);
  const choice = personalChoice(facts,4,{ mode:"plain", expression:"personal" });
  expect(choice.chosen.option).toMatchObject({verb:"hand",params:{item:"scissors",to:"@alex"},basis:"request"});
  expect(choice.chosen.option.speech).toBeUndefined();
});
test("an expression never observes the listener's hidden tools", () => {
  const {a,b,w,view} = pair();
  a.goal = "I need cardboard for the private craft project.";
  const m = personalMemory(a,"two",true);
  const first = m.observe(w,view,undefined);
  w.addItem(b.id,{ id:"s",kind:"tool",label:"scissors",count:1 });
  expect(m.observe(w,view,undefined)).toEqual(first);
  expect(first.legal.some(o => o.speech?.expression?.reason==="cut")).toBe(true);
});

test("a hidden occupant changes no choice and only a real visit can test the bathroom door", () => {
  const { a,b,w,view } = pair();
  w.of(a.id).spot = "living room";
  // A real reason to wash keeps both trials independent of the wake window.
  w.of(a.id).finished=new Map([["use toilet",w.seconds()-45]]);
  const observe = (spot: string) => {
    w.of(b.id).spot = spot;
    return Array.from({length:12},(_,i) => personalMemory(a,String(i),true).observe(w,view,undefined));
  };
  const away = observe("bedroom"), inside = observe("bathroom");
  expect(away.some(f=>f.legal.some(o=>o.params.to==="bathroom"))).toBe(true);
  expect(inside).toEqual(away);
  expect(w.targets(a.id).fields["go.to"]).toContain("bathroom");
});

test("a door refusal can expire after waiting even if the hidden occupant has not moved", () => {
  const { a,b,w,view } = pair();
  w.of(a.id).spot = "living room";
  w.of(b.id).spot = "bathroom";
  const memory = personalMemory(a,"two");
  const door: Option = {verb:"go",params:{to:"bathroom"},goal:"wash",drive:"comfort",finish:false};
  const retry = () => memory.observe(w,view,undefined).legal.some(o=>o.params.to==="bathroom");
  const start = w.seconds();
  const why = w.bathroomRefusal(a.id);
  expect(why).toMatch(/door is shut/);
  memory.remember(w,view,door,start,why,false,150);
  view.simTimeSec = start+1;
  w.of(b.id).spot = "bedroom";
  expect(retry()).toBe(false);
  w.of(b.id).spot = "bathroom";
  view.simTimeSec = start+301;
  expect(retry()).toBe(true);
});

test.each(["hammer","sewing needle","field guide"])("borrow a %s from a personal need without reading the lender's bag", item => {
  const { a,b,w,view,hear } = pair();
  a.goal = "I need a "+item+".";
  const borrower=personalMemory(a,"two",true);
  const old=borrower.observe(w,view,undefined);
  w.addItem(b.id,{id:"kit",kind:"tool",label:item,count:1});
  expect(borrower.observe(w,view,undefined)).toEqual(old);
  const ask=old.legal.find(o=>o.speech?.topic==="request")?.speech;
  expect(ask?.fact).toBe(item);
  for(const text of wordings(ask!)){
    w.of(b.id).heard=[];
    hear(a.id,b.id,text);
    const loan=personalMemory(b,"two",true).observe(w,view,undefined);
    expect(loan.legal.some(o=>o.verb==="hand" && o.params.item===item)).toBe(true);
  }
  w.addItem(a.id,{id:"mine",kind:"tool",label:item,count:1});
  expect(borrower.observe(w,view,undefined).missingTool).toBeUndefined();
});

test("evening greetings and questions do not presume morning or breakfast", () => {
  const {a,b,w,view}=pair();
  view.minute=1260;
  view.simTimeSec=1260*60;
  const talk=personalMemory(a,"two",true).talk!;
  for(const topic of ["hello","food","wellbeing"] as const){
    const s={act:topic==="hello"?"greet" as const:"ask" as const,listener:b.id,topic};
    expect(wordings({...s,expression:talk.expression(w,s)}).join(" ")).not.toMatch(/morning|breakfast/i);
  }
});

test("someone already sitting on a full sofa can keep using that seat",()=>{
  const agents=["a","b","c"].map(id=>person(id,"nobody"));
  const places=[worldPlace({id:"flat",name:"Flat",kind:"home"})];
  const view:WorldView={places,minute:550,time:"09:10",where:()=>({moving:false,place:"flat"})};
  const w=createWorld({seed:"test",agents,places,view,wake(){}});
  w.settle(new Map());
  for(const a of agents){w.of(a.id).spot="living room";w.of(a.id).sitting=true;}
  const f=personalMemory(agents[0]!,"test",true).observe(w,view,{fatigue:.9,hunger:0,hydration:0,stress:0,valence:0,arousal:0,lastMealMin:0});
  expect(f.nearby?.seats[0]?.free).toBe(0);
  expect(f.legal.some(o=>o.params.thing==="sofa")).toBe(true);
});

test("a suggested art project cannot produce a drawing without local tools and paper",()=>{
  const {a,w,view}=pair();
  const memory=personalMemory(a,"two",true,"drawing");
  w.of(a.id).spot="living room";
  const choices=()=>memory.observe(w,view,undefined).legal;
  expect(choices().some(o=>o.goal==="drawing" || o.speech?.fact==="pencils")).toBe(false);
  w.addItem(a.id,{id:"p",kind:"tool",label:"pencils",count:1});
  expect(choices().some(o=>o.goal==="drawing")).toBe(false);
  w.addItem(a.id,{id:"s",kind:"tool",label:"sketchbook",count:1});
  expect(choices().some(o=>o.goal==="drawing")).toBe(true);
  w.of(a.id).spot="bathroom";
  expect(choices().some(o=>o.goal==="drawing")).toBe(false);
});

test("a walk can end at a shut door without completing the intention or blocking another trip",()=>{
  const {a,b,w,view}=pair();
  w.of(a.id).spot="living room"; w.of(b.id).spot="bathroom";
  const m=personalMemory(a,"door");
  const door:Option={verb:"go",params:{to:"bathroom"},goal:"wash",drive:"comfort",finish:false};
  const start=w.seconds();
  m.remember(w,view,door,start,undefined,false,150);
  expect(m.observe(w,view,undefined).recent).toHaveLength(0);
  view.simTimeSec=start+10;
  m.blocked(w,"go: The bathroom door is shut. Someone is inside.");
  const after=m.observe(w,view,undefined);
  expect(after.intention).toBeUndefined();
  expect(after.recent).toMatchObject([{goal:"wash",ok:false}]);
  expect(after.refused).toMatchObject([{act:"go bathroom"}]);
  view.simTimeSec=start+129;
  expect(m.observe(w,view,undefined).legal.some(o=>o.params.to==="bathroom")).toBe(false);
  view.simTimeSec=start+311;
  expect(m.observe(w,view,undefined).legal.some(o=>o.params.to==="bathroom")).toBe(true);
  m.remember(w,view,door,w.seconds(),undefined,false,150);
  w.of(a.id).spot="bathroom";w.of(b.id).spot="bedroom";
  expect(m.observe(w,view,undefined).recent.at(-1)).toMatchObject({goal:"wash",ok:true});
});

test("hunger can interrupt a book and the reader can return to the exact balance", () => {
  function reading(hunger:number) {
    const {a,w,view} = pair();
    a.goal="Read my book.";
    w.of(a.id).spot="kitchen";
    w.addItem(a.id,{id:"paperback",kind:"tool",label:"book",count:1});
    const m=personalMemory(a,"two",true);
    const start=w.seconds();
    const book:Option={verb:"use",params:{action:"read",thing:"book"},goal:"read",drive:"curiosity",finish:true};
    const task={agent:a.id,place:"flat",room:"kitchen",action:"read",prop:"book",taskId:"read",toolId:"paperback",startedSec:start,durationSec:300};
    w.activeTasks.set(a.id,task);
    m.remember(w,view,book,start,undefined,true,180);
    view.simTimeSec=start+80;
    const f=m.observe(w,view,{hunger,hydration:0,fatigue:0,stress:0,valence:0,arousal:0,lastMealMin:0});
    return {f,w,a,view,m,task,start,choice:personalChoice(f,4,{mode:"plain",expression:"personal"}).chosen.option};
  }
  expect(reading(.1).choice.goal).toBe("pause");
  const {f,w,a,view,m,task,start,choice}=reading(.95);
  expect(f.competingWith).toBe("read");
  expect(choice.goal).toBe("eat");
  w.workProgress.pause(task,w.seconds());
  w.activeTasks.delete(a.id);
  m.remember(w,view,choice,w.seconds(),undefined,true,150);
  view.simTimeSec=start+125;
  const again=m.observe(w,view,undefined);
  expect(again.legal.find(o=>o.goal==="read")).toMatchObject({requiresSec:220});
  expect(personalChoice(again,4,{mode:"plain",expression:"personal"}).chosen.option.goal).toBe("read");
  expect(w.workProgress.begin(task,w.seconds(),300,false)).toMatchObject({durationSec:220,resumedFrom:"read"});
});

test("a book beside a cup remains the main activity between sips",()=>{
  const {a,w,view}=pair();
  const m=personalMemory(a,"two",true);
  const me=w.of(a.id), start=w.seconds();
  me.spot="kitchen";
  me.openCup={id:"cup",label:"cup of tea",place:"flat",zone:"kitchen",total:4,left:3,at:start};
  w.activeTasks.set(a.id,{agent:a.id,place:"flat",room:"kitchen",prop:"book",action:"read",taskId:"reading",startedSec:start,durationSec:300});
  m.remember(w,view,{verb:"use",params:{thing:"book",action:"read"},drive:"curiosity",goal:"read",finish:true},start,undefined,true,200);
  expect(m.nextSip(w)).toBeUndefined();
  let gap=1;
  for (;gap<=180;gap++) {
    view.simTimeSec=start+gap;
    if (m.nextSip(w)) break;
  }
  expect(gap).toBeGreaterThanOrEqual(15);
  expect(gap).toBeLessThanOrEqual(180);
  const sip=personalChoice(m.observe(w,view,undefined),4,{mode:"plain",expression:"personal"}).chosen.option;
  expect(sip.goal).toBe("sip");
  m.remember(w,view,sip,w.seconds(),undefined,true,200);
  expect(m.observe(w,view,undefined).intention?.goal).toBe("read");
});

test("an ordinary late morning does not prompt a shower after a hobby",()=>{
  const {a,w,view}=pair();
  a.age=9;
  w.of(a.id).spot="bathroom";
  const shower=()=>Array.from({length:24},(_,i)=>personalMemory(a,String(i),true).observe(w,view,undefined))
    .some(f=>f.legal.some(o=>o.params.action==="take shower"));
  expect(shower()).toBe(false);
  view.minute=450;
  expect(shower()).toBe(true);
});

test("a familiar hungry answer can interrupt reading, a question or unclear words cannot",()=>{
  function after(text:string, band:"clear"|"partial") {
    const {a,b,w,view}=pair();
    w.of(a.id).spot=w.of(b.id).spot="kitchen";
    const m=personalMemory(a,"two",true);
    w.activeTasks.set(a.id,{agent:a.id,place:"flat",room:"kitchen",action:"read",prop:"book",taskId:"read",startedSec:w.seconds()-80,durationSec:300});
    w.of(a.id).heard.push({band,line:"hungry",speaker:b.name,who:b.id,place:"flat",text,called:false,read:false,minute:560,untilSec:w.seconds()-1});
    const f=m.observe(w,view,{hunger:.49,hydration:0,fatigue:0,stress:0,valence:0,arousal:0,lastMealMin:0});
    return personalChoice(f,4,{mode:"plain",expression:"personal"}).chosen;
  }
  expect(after("Hungry?","clear").option.goal).not.toBe("eat");
  expect(after("I'm hungry.","partial").option.goal).not.toBe("eat");
  const hungry=after("I'm hungry.","clear");
  expect(hungry.option.goal).toBe("eat");
  expect(hungry.reasons.map(r=>r.fact)).toContain("hungry together");
});

test("a material can suggest a step only when it enters the person's reach",()=>{
  const {a,b,w,view}=pair();
  a.goal="Assemble a miniature bridge.";
  w.of(a.id).spot="living room";
  const m=personalMemory(a,"two",true,"none");
  const cardboard={id:"sheet",label:"cardboard",kind:"tool" as const,count:1};
  const observe=()=>m.observe(w,view,undefined);
  const old=observe();
  expect(old.projects).not.toContain("cut");
  w.addItem(b.id,cardboard);
  expect(observe()).toEqual(old);
  w.of(b.id).items=[];
  w.addItem(a.id,cardboard);
  const f=observe();
  expect(f.projects).toContain("cut");
  expect(f.missingTool).toBe("scissors");
  expect(f.legal.some(o=>o.params.action==="cut cardboard")).toBe(false);
});
