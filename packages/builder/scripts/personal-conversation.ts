import { checkpoint } from "./personal-checkpoint.ts";
import { loanLabel, requestedItem } from "./personal-loans.ts";
import { packageLabel, requiresBothHands } from "@noopolis/model";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { World } from "./society-world.ts";
import type { Option, Speech, Topic } from "./personal-choice.ts";
import { mannerOf, personalNews, relationTo, relevantListener, type ContactEvidence, type Expression } from "./personal-expression.ts";
import { visibleActivity } from "./personal-subjects.ts";
import { topicOf } from "./personal-speech.ts";

export function conversationTopic(text: string): Topic | undefined {
  if (/^Is there a bathroom I can use\?/i.test(text)) return "washroom";
  if (/^(?:Mind if I watch|Can I watch for a bit|Worth a read|How.s the book|Any good, that book|What.s cooking|What are you making|Did you find the |Any luck with the |Still going later|Still planning to go)/i.test(text)) return "work";
  if (/^(?:What sounds good|What do you feel like eating)\?/i.test(text)) return "food";
  if (/^Everything all right\?/i.test(text)) return "wellbeing";
  if (requestedItem(text)) return "request";
  return topicOf(text);
}

interface Loan { item: string; from: string; at: number }
export interface News { listener: string; time: number; subject?: string; age?: number }
export function conversation(spec: AgentMindSpec) {
  const { id } = spec;
  const seen = new Map<string, number>(), lenders = new Map<string, Loan>(), offers = new Map<string, Loan>();
  const told = new Set<string>();
  let thanks: Loan | undefined, cooking: { taskId:string; item:string } | undefined;
  function notice(world: World, items: readonly string[], room: string) {
    const now = world.seconds();
    if (room === "kitchen" && world.placeOf(id)?.id === spec.home) {
      for (const item of items) {
        const name = loanLabel(item);
        if (name) seen.set(name, now);
      }
    }
    for (const offer of world.offers) if (offer.to === id && world.nextTo(id, offer.from)) {
      const item = loanLabel(offer.item.label);
      if (item) offers.set(item, { item, from: offer.from, at: now });
    }
  }
  function remember(o: Option, now: number) {
    if (o.verb === "take" && o.basis === "offer" && o.target && o.params.item) {
      thanks = { item: o.params.item, from: o.target, at: now };
      const label = loanLabel(o.params.item);
      if (label) lenders.set(label, thanks);
    }
    if (o.speech?.topic === "thanks" || o.goal === "thanks") thanks = undefined;
    if (o.speech?.expression?.reason === "scheduled") told.add(o.speech.fact ?? "");
  }
  function evidence(item: string, who: string, now: number): ContactEvidence {
    const offered = offers.get(item), previous = lenders.get(item);
    if (offered?.from === who && now - offered.at < 90) return { id: who, evidence: "offered" };
    if (previous?.from === who && now - previous.at < 86400) return { id: who, evidence: "gave" };
    return { id: who };
  }
  function expression(world: World, s: Speech, requested?: string): Expression {
    const me = world.of(id), work = world.activeTasks.get(id), now = world.seconds();
    const parent = spec.parents?.find(p => p.id === s.listener);
    const e: Expression = { shared:true, ...(s.topic === "hello" && {morning:isMorning(world)}), ...(/lively|energetic|impulsive/i.test(spec.traits?.join(" ") ?? "") && {eager:true}), ...(parent?.title && {title:parent.title === "mother" ? "Mom" : "Dad"}),
      ...(work && {brief:true}), manner: mannerOf(spec), relation: relationTo(spec, s.listener), recent: [
      ...me.said.slice(-2).map(l => l.text),
      ...me.heard.filter(l => l.band === "clear" && (l.untilSec ?? now) <= now).slice(-2).map(l => l.text),
    ] };
    if (s.act === "decline" && requested) {
      e.item = requested;
      const owned = me.items.find(x => loanLabel(x.label) === requested);
      if (!owned) e.reason = now - (seen.get(requested) ?? -Infinity) < 300 ? "seenKitchen" : "missing";
      else if (work?.toolId === owned.id && /^(draw|sketch)$/.test(work.action)) e.reason = "drawing";
      else if (work?.toolId === owned.id && work.action === "cut cardboard") e.reason = "cutting";
      else if (work && requiresBothHands(work.prop, work.action)) e.reason = "busy";
    } else if (s.act === "offer" && s.fact && loanLabel(s.fact)) {
      e.reason = "requested"; e.item = s.fact;
    } else if (s.act === "ask" && s.topic === "request" && s.fact) {
      e.item = s.fact;
      const proof = evidence(s.fact, s.listener, now).evidence;
      if (proof) e.evidence = proof;
    } else if (s.topic === "thanks" && s.fact) {
      e.reason = "received"; e.item = s.fact;
    } else if (s.act === "tell" && s.topic === "food" && s.fact?.startsWith("I made ")) {
      e.reason = "made"; e.item = s.fact.slice(7);
    } else if (s.act === "tell" && s.topic === "wellbeing" && s.fact === "I'm tired") e.reason = "tired";
    return { ...e, ...s.expression };
  }
  function news({ listener, time, subject, age }: News): Speech | undefined {
    if (thanks?.from === listener && time - thanks.at < 20) return personalNews("received", thanks.item, listener);
    if (subject && age !== undefined && age > 30 && age <= 300 && ["partner","child","parent"].includes(relationTo(spec, listener))) {
      const s = personalNews("scheduled", subject, listener);
      if (!told.has(s.fact ?? "")) return { ...s, expression: { reason: "scheduled", item: subject } };
    }
    return undefined;
  }
  function address(legal: Option[], now: number) {
    const requests = legal.filter(o => o.speech?.act === "ask" && o.speech.topic === "request");
    const s = requests[0]?.speech;
    if (!s?.fact || requests.length < 2) return;
    const contacts = requests.flatMap(o => o.speech ? [evidence(s.fact!, o.speech.listener, now)] : []);
    if (!contacts.some(c => c.evidence)) return;
    const who = relevantListener(s, contacts);
    for (const o of requests) if (o.speech?.listener !== who) legal.splice(legal.indexOf(o), 1);
  }
  function preparation(taskId:unknown, item:unknown) {
    if (typeof taskId === "string" && typeof item === "string") cooking = {taskId,item};
  }
  return { notice, clock:checkpoint({seen,lenders,offers,told},()=>({thanks,cooking}),state=>{({thanks,cooking}=state);}), remember, expression, news, address, preparation,
    thankWho: (now:number) => thanks && now-thanks.at<20 ? thanks.from : undefined,
    ingredient: (taskId?:string) => cooking && cooking.taskId === taskId ? cooking.item : undefined };
}

const isMorning = (w: World) => w.minute() % 1440 >= 300 && w.minute() % 1440 < 720;

/** A slow formulation may outlive the fact that justified it. */
export function stillTrue(world: World, id: string, s: Speech) {
  const e = s.expression;
  if (e?.morning && !isMorning(world)) return false;
  if (s.fact === "Just started.") {
    const reading = world.activeTasks.get(id);
    return reading?.action === "read" && !reading.resumedFrom && world.seconds() - reading.startedSec + (reading.elapsedSec ?? 0) < 40;
  }
  if (e?.subject && ["drawing","reading","playful","cooking"].includes(e.subject.kind))
    return visibleActivity(world,id,s.listener)?.taskId === e.subject.source;
  if (!e?.reason) return true;
  const work = world.activeTasks.get(id);
  switch (e.reason) {
    case "drawing": return !!work && /^(draw|sketch)$/.test(work.action);
    case "cutting": return work?.action === "cut cardboard";
    case "busy": return !!work && requiresBothHands(work.prop, work.action);
    case "requested": return world.of(id).items.some(i => packageLabel(i) === e.item);
    case "missing": return !world.of(id).items.some(i => loanLabel(i.label) === e.item);
    default: return true;
  }
}
