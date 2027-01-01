import { handsFull } from "./society-carrying.ts";
import { conversationTopic, stillTrue } from "./personal-conversation.ts";
import type { AgentMindSpec, BodyAction, WorldView } from "./society-bodies.ts";
import { hash } from "./society-bodies.ts";
import type { SocietyOptions } from "./society-options.ts";
import type { BodyBudget } from "./society-interoception.ts";
import type { World } from "./society-world.ts";
import type { AgentTool } from "./society-payload.ts";
import { decisionReceipt, logWake } from "./society-turn-evidence.ts";
import { walkingSecondsLeft } from "./society-home-rooms.ts";
import { aboard, meetingPlace } from "./society-transit.ts";
import { structuredActionSeed } from "./society-action-format.ts";
import { personalChoice, legalDigest, type Option, type PersonalSettings } from "./personal-choice.ts";
import { personalMemory, inReach } from "./personal-facts.ts";
import { topicOf, wordings } from "./personal-speech.ts";
import { voiceLine } from "./personal-words.ts";

interface Hooks {
  options: SocietyOptions;
  settings: PersonalSettings;
  world: World;
  view: WorldView;
  needs: (id: string) => BodyBudget | undefined;
  model: (row: Record<string, unknown>) => void;
  track: (work: Promise<void>) => void;
  verbs: (agent: AgentMindSpec, tape: Record<string, unknown>, session?: Option["session"]) => AgentTool[];
  wakeSnap: Map<string, { place?: string | undefined; simSec?: number | undefined }>;
  decided: Map<string, BodyAction>;
  acted: (spec: AgentMindSpec, action: BodyAction, at: number) => void;
}
type Receipt = Awaited<ReturnType<typeof voiceLine>>;
type Proposal = { option: Option; tape: Record<string, unknown>; seed: number; place: string | undefined };
interface Pending { proposal: Proposal; work: Promise<void>; result?: Receipt }

function personalBody(spec: AgentMindSpec, hooks: Hooks) {
  const { world, options, settings, view, decided, wakeSnap } = hooks;
  const { id } = spec, key = options.seed + "/" + id, memory = personalMemory(spec, options.seed, settings.expression === "personal");
  const run = options.models[id], tick = () => view.tick ?? 0;
  let waitingAt: string | undefined, waitingSince = 0, vehicle: string | undefined;
  let next: number | undefined, turn = 0, requests = 0, pending: Pending | undefined, acting = false, fault: unknown;
  const track = (work: Promise<void>) => hooks.track(work.catch(e => { fault = e; }));
  function drop(p: Proposal, result: Receipt, dropped: string) {
    world.log("personal-choice", { ...p.tape, agent: id, appliedTick: tick(), applied: false, dropped,
      verb: p.option.verb, params: p.option.params, route: result.route, words: result.words });
    next = world.seconds() + 2;
  }
  async function apply(p: Proposal, at: number, reply?: Receipt) {
    const { option: o, seed } = p, speech = o.speech, now = world.seconds();
    if (reply && speech && (world.sleeping(id) || meetingPlace(view.where(id)) !== p.place || !inReach(world, id, speech.listener))) {
      drop(p, reply, "out of reach");
      return;
    }
    if (reply && speech && !stillTrue(world, id, speech)) {
      drop(p, reply, "fact changed");
      return;
    }
    const lines = speech ? wordings(speech) : [];
    const line = reply?.line ?? lines[hash(seed + "/plain") % lines.length];
    const tape = { ...p.tape, appliedTick: tick(), route: reply?.route ?? (speech ? "plain" : "local"), ...(reply && { words: reply.words }) };
    const tool = hooks.verbs(spec, tape, o.session).find(t => t.name === o.verb);
    if (!tool) throw Error("No verb for " + o.verb);
    const start = world.record.length;
    decided.delete(id);
    wakeSnap.set(id, { place: p.place, simSec: view.simTimeSec });
    try {
      await tool.execute("personal-" + seed, { ...o.params, ...(line && { text: line }) });
      const events = world.record.slice(start).filter(e => e.agent === id);
      const event = events.find(e => e.kind === "verb");
      if (!event) throw Error("Missing personal verb for " + id + " " + o.verb);
      const { choice, text, outcome } = decisionReceipt(events, "", decided.get(id));
      world.log("decided", { agent: id, beat: at, text, outcome });
      if (choice && !world.sleeping(id)) hooks.acted(spec, choice, at);
      if (o.verb === "wait" && event.ok) { waitingAt = world.placeOf(id)?.id; waitingSince = now; }
      else waitingAt = undefined;
      if (event.ok === true && memory.talk) {
        memory.talk.remember(o, now);
        const use = events.find(e => e.kind === "used" && e.action === "cook");
        if (use) memory.talk.preparation(use.taskId,use.ingredient);
      }
      memory.remember(world, view, o, now, event.ok === true ? undefined : typeof event.result === "string" ? event.result : "", world.activeTasks.has(id), settings.patience ?? 150);
      next = now + (event.ok !== true ? 5 : speech ? speech.act === "part" || speech.act === "offer" ? 3 : 7 + seed % 9
        : o.verb === "go" ? 10 : o.verb === "wait" ? 24 + seed % 10 : 3 + seed % 7);
    } finally { wakeSnap.delete(id); }
  }
  function dispatch(p: Proposal, at: number, reply?: Receipt) {
    acting = true;
    track(apply(p, at, reply).finally(() => { acting = false; }));
  }
  function step(at: number) {
    if (fault) throw fault;
    if (acting) return;
    const now = world.seconds(), askedTick = tick();
    const focus = memory.focus, workNow = world.activeTasks.get(id);
    if (focus && !world.sleeping(id)) focus.notice(now, [...world.handles.keys()].filter(who => inReach(world, id, who)), world.of(id).heard, world.nameOf);
    if (pending) {
      const { proposal, result } = pending;
      if (!result || result.cutoff || (result.due ?? 0) > askedTick) return;
      pending = undefined;
      dispatch(proposal, at, result);
      return;
    }
    if (world.sleeping(id) || walkingSecondsLeft(world, id) > 0) return;
    const here = view.where(id), me = world.of(id);
    if (here.moving && !here.riding || (me.said.at(-1)?.untilSec ?? 0) > now || world.speech.inProgress(id).length) return;
    next ??= now + (memory.pace ? memory.pace.absorbed ? 0 : memory.pace.firstDelay : 2 + hash(key + "/first") % 26);
    // Somebody who gets on thinks of their stop at once. The next one can be theirs.
    const boarded = aboard(here.riding) ? here.riding.vehicle : undefined;
    if (boarded && boarded !== vehicle) next = Math.min(next, now + 1 + hash(key + "/" + boarded) % 3);
    vehicle = boarded;
    const heard = me.heard.filter(l => !l.read && (l.untilSec ?? now) <= now);
    const offered = !workNow && world.offers.some(o => o.to === id && world.nextTo(id, o.from) && (!focus || !handsFull(me, o.item)));
    const addressed = heard.find(l => l.called && !l.toward && l.band === "clear" && (memory.talk ? conversationTopic : topicOf)(l.text));
    if (focus && addressed && now - (addressed.untilSec ?? 0) < focus.delay(addressed, workNow)) return;
    const called = offered || !!addressed || !!focus && heard.some(l => l.called && !l.toward && l.band === "clear" && l.speaker && memory.expects(world, l.speaker, now));
    const atPost = !here.riding && !!waitingAt && waitingAt === world.placeOf(id)?.id && world.placeOf(id)?.kind !== "home";
    const onTime = spec.day?.some(l => l.at === view.minute && l.to !== here.place);
    const working = world.activeTasks.has(id);
    // Continue a physical activity or a watch at the post. A fresh address can still interrupt it.
    const thought = focus && now >= next && focus.thought(now, workNow);
    if (!thought && !called && !onTime && !memory.oweItem(now) && (working || atPost && now - waitingSince < 900 && !heard.length)) return;
    if (now < next && !called) return;
    const seed = structuredActionSeed(key + "/choice", turn + 1);
    me.waitingFor = undefined;
    const input = memory.observe(world, view, hooks.needs(id));
    const { chosen, version } = personalChoice(input, seed, settings);
    const { legal, ...facts } = input, { option, reasons } = chosen, speech = option.speech;
    if (focus && option.verb === "wait" && (working || input.waitingForReply)) {
      next = now + (working ? 5 : 2);
      return;
    }
    turn++;
    const tape = { version, seed, goal: option.goal, legalDigest: legalDigest(legal), facts, reasons, askedTick, beat: at,
      ...(option.session && { session: option.session }),
      ...(speech?.expression && { expression: speech.expression }),
      ...(speech && { speechAct: speech.act, listener: speech.listener, topic: speech.topic, ...(speech.fact && { fact: speech.fact }) }) };
    const proposal = { option, tape, seed, place: meetingPlace(here) };
    logWake(world, id, at, "Personal choice", heard.filter(l => l.read), view);
    if (!speech || settings.mode === "plain" || run?.source !== "endpoint" || focus && wordings(speech).length === 1) {
      dispatch(proposal, at);
      return;
    }
    const work = voiceLine(speech, seed, {
      run, seed: key + "/words", next: () => ++requests, replay: !!options.personalReplay,
      onCall(ms, reply, prompt, system, request) {
        hooks.model({ minute: view.minute, time: view.time, tick: tick(), kind: "model", call: "words-" + request,
          agent: id, purpose: "words", source: run.source, provider: run.provider, model: run.model, asked: askedTick,
          ms: Math.round(ms), stop: "stop", system, messages: [{ role: "user", content: prompt }], earlier: 0, tools: [], reply, calls: [] });
      },
    }, new AbortController().signal).then(result => { if (pending) pending.result = result; }).catch(e => { fault = e; });
    pending = { proposal, work };
    // Only the offline tape must be read before advancing. Live requests never join the tick barrier.
    if (options.personalReplay) track(work);
  }
  return {
    id, step,
    blocked(why: string) { memory.blocked(world, why); next = world.seconds() + 5; },
    check() { if (fault) throw fault; },
    async finish() {
      if (!pending) return;
      await pending.work;
      if (pending.result && !pending.result.open) drop(pending.proposal, pending.result, "cutoff");
      pending = undefined;
    },
  };
}

export function personalRuntime(hooks: Hooks) {
  const people = hooks.options.agents.map(spec => personalBody(spec, hooks));
  return {
    step(at: number) { for (const person of people) person.step(at); },
    blocked(id: string, why: string) { people.find(p => p.id === id)?.blocked(why); },
    async idle(final: boolean) {
      if (final) for (const person of people) await person.finish();
      for (const person of people) person.check();
    },
  };
}
