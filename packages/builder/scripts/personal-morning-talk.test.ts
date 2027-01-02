import { expect, test } from "vitest";
import { flat } from "./personal-flat-fixture.ts";
import { collectMorning, restoreMorning, sealMorning } from "./personal-morning.ts";
import { hashedNear } from "./personal-talk-near.ts";
import { TALK_DEFAULT, talkMemory, type TalkSelf } from "./personal-talk.ts";

test("a reply keeps its first reading and a line still in progress can be taken back after the cut", () => {
  const prior = talkMemory(TALK_DEFAULT, hashedNear());
  const h = { text:"So, want some mate? I just made it.", from:"ben", at:99, line:"line-1" };
  const parsed = prior.hear(h,99);
  expect(parsed?.slots.item).toBe("mate");
  const self: TalkSelf = { now:100, manner:"casual", playful:false, sociability:.6, openness:.6, company:.6,
    hunger:.2, tiredness:.2, thirst:.2, busy:false, day:true, clauses:[],
    facts:[{id:"doing/paint",kind:"doing",source:"done",at:0,proof:"",action:"paint"}] };
  const others = [{id:"ben",name:"Ben",relation:"partner" as const,warmth:.8}];
  const line = prior.propose(self,others).find(c => c.family === "doing")!;
  prior.said(line,line.lines[0]!,100);
  const next = talkMemory(TALK_DEFAULT, hashedNear(), () => { throw Error("read twice"); });
  next.clock.load(prior.clock.save());
  expect(next.hear({...h,line:"before/line-1"},101)).toEqual(parsed);
  const told = () => next.propose(self,others).find(c => c.family === "doing")!.reasons.some(r => r.fact === "already told Ben");
  expect(told()).toBe(true);
  next.unsay();
  expect(told()).toBe(false);
  expect(next.recent()).toHaveLength(0);
  expect(prior.recent()).toHaveLength(1);
});

test("a voice crosses the first frame without early words and breaks off once", () => {
  const before=flat({},{},true), after=flat({},{},true);
  before.view.simTimeSec=32399;
  before.view.minute=539;
  const text="I want to take the bus to the new shop on the corner this morning.";
  before.world.speak("ben",text,"normal","ana");
  before.world.of("ana").seenSigns.add("Open late");
  const morning=sealMorning({format:"morning-1",scene:"flat",input:"test",rule:48,startMinute:540,seed:"small"},
    collectMorning(before.world,before.runtime.clocks,()=>undefined,()=>undefined));
  const w=after.world;
  restoreMorning(w,after.runtime.clocks,JSON.parse(JSON.stringify(morning)),()=>{},()=>{});
  expect(w.of("ana").seenSigns.has("Open late")).toBe(true);
  expect(w.speech.voices("ana")).toEqual([{speaker:"Ben",started:32399}]);
  expect(w.of("ana").heard).toHaveLength(0);
  const spoken=before.world.of("ben").said.at(-1)!;
  const prefix=w.speech.cut("before/"+spoken.line,text,spoken.untilSec!);
  expect(prefix).not.toBe(text);
  after.view.simTimeSec=spoken.untilSec!+1;
  w.speech.advance();
  expect(w.of("ana").heard).toMatchObject([{band:"partial",text:prefix}]);
});

test("a question about an earlier sentence does not become new at the cut",()=>{
  const prior=talkMemory(TALK_DEFAULT,hashedNear());
  const h={from:"ben",at:100,line:"line-17",text:"I'm tired."};
  expect(prior.hear(h,100)?.family.id).toBe("need.tired");
  const self:TalkSelf={now:650,manner:"casual",playful:false,sociability:.6,openness:.6,company:.6,
    hunger:.2,tiredness:.2,thirst:.2,busy:false,day:true,clauses:[],facts:[]};
  const others=[{id:"ben",name:"Ben",relation:"partner" as const,warmth:.8}];
  const ask=prior.propose(self,others).find(o=>o.family==="ask.better")!;
  prior.said(ask,ask.lines[0]!,650);
  const next=talkMemory(TALK_DEFAULT,hashedNear());
  next.clock.load(prior.clock.save());
  const same=next.propose({...self,now:900},others).filter(o=>o.family==="ask.better");
  expect(same.every(o=>o.reasons.some(r=>r.fact==="already told Ben"))).toBe(true);
});

test("a planned visit already made before the cut stays made",()=>{
  const setup=()=>flat({day:[{at:540,to:"office"}]},{},true);
  const prior=setup(), next=setup();
  prior.world.log("go",{agent:"ana",place:"office",minute:520});
  prior.world.log("arrive",{agent:"ana",place:"office",minute:522});
  next.runtime.clocks.get("ana")!.load(prior.runtime.clocks.get("ana")!.save());
  expect(next.world.of("ana").reached).toEqual([[540,"09:00"]]);
});
