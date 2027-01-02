import { visitPlan } from "./society-continuity.ts";
import { checkpoint, sections } from "./personal-checkpoint.ts";
import { OTHER_LEFT } from "./society-tasks.ts";
import { asides, ownAsides } from "./personal-asides.ts";
import { reachableOffers } from "./personal-answers.ts";
import { opening } from "./personal-opening.ts";
import { scent } from "./personal-pan.ts";
import { alreadyAsked } from "./personal-hearing.ts";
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
import { personalChoice, legalDigest, type Option, type PersonalSettings, type Reason } from "./personal-choice.ts";
import { broughtFromHome, initialBag } from "./society-packed.ts";
import { lifeOf } from "./personal-life-draft.ts";
import { checkedLife, lifeProfile, rulesLife } from "./personal-life-record.ts";
import { personalMemory, inReach } from "./personal-facts.ts";
import { voicesOf } from "./personal-talk-voice.ts";
import { topicOf, wordings } from "./personal-speech.ts";
import { voiceLine } from "./personal-words.ts";
import { choiceEntry } from "./personal-why.ts";
import type { CognitionFeedEntry } from "./society-cognition-bridge.ts";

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
  interrupt?: (id:string,why:string)=>void;
  acted: (spec: AgentMindSpec, action: BodyAction, at: number) => void;
  /** Tells the viewer what was chosen and why. */
  chose?: (agent: string, entry: CognitionFeedEntry) => void;
}
type Receipt = Awaited<ReturnType<typeof voiceLine>>;
type Proposal = { option: Option; reasons: readonly Reason[]; tape: Record<string, unknown>; seed: number; place: string | undefined };
interface Pending { proposal: Proposal; work: Promise<void>; result?: Receipt }

function personalBody(spec: AgentMindSpec, hooks: Hooks) {
  const { world, options, settings, view, decided, wakeSnap } = hooks;
  const project = options.personalProjects?.find(row=>row.agent===spec.id);
  let recordedProject = false, recordedVoice = false;
  const profile = lifeProfile(spec, world.nameOf, options.seeds?.[spec.id], world.changes.life), saved = options.personalLives?.find(row => (row as { agent?: unknown }).agent === spec.id);
  const level = world.changes.life, life = level && settings.expression === "personal" ? saved ? checkedLife(saved, profile) : level === 2 ? lifeOf(profile, spec.life) : rulesLife(profile) : undefined;
  const household = new Set(options.agents.filter(a => a.home === spec.home && a.id !== spec.id).map(a => a.id));
  let recordedLife = !life;
  const { id } = spec, key = options.seed + "/" + id, memory = personalMemory(spec, options.seed, settings.expression === "personal", project?.result, life && level ? { life, profile, household, level, home: spec.home } : undefined,
    settings.talk, world.changes.talk.includes("voice sheet") ? voicesOf(options.personalVoices) : undefined, world.changes.exact,
    new Map(options.agents.filter(a => a.id !== spec.id && a.home && (spec.ties?.some(t => t.other === a.id) || spec.knows?.includes(a.id))).map(a => [a.id, a.home!])));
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
    if (reply && speech && (world.sleeping(id) || meetingPlace(view.where(id)) !== p.place || (!inReach(world, id, speech.listener) && !(world.changes.rules>=12 && o.params.volume==="shout" && speech.fact==="Food is ready")))) {
      drop(p, reply, "out of reach");
      return;
    }
    if (reply && speech && memory.talk && alreadyAsked(world.of(id),speech,now)) {
      drop(p,reply,"already heard the question");
      return;
    }
    if (reply && speech && !stillTrue(world, id, speech)) {
      drop(p, reply, "fact changed");
      return;
    }
    const lines = speech ? wordings(speech) : [];
    const line = reply?.line ?? lines[hash(seed + "/plain") % lines.length];
    const tape = { ...p.tape, ...(world.changes.rules>=11 && o.pauseTask && {pauseTask:o.pauseTask}), appliedTick: tick(), route: reply?.route ?? (speech ? "plain" : "local"), ...(reply && { words: reply.words }) };
    const tool = hooks.verbs(spec, tape, o.session).find(t => t.name === o.verb);
    if (!tool) throw Error("No verb for " + o.verb);
    const start = world.record.length;
    decided.delete(id);
    wakeSnap.set(id, { place: p.place, simSec: view.simTimeSec });
    const reason=o.goal==="approach call"?"went toward a call":o.goal==="pour" && o.verb==="go"?"heard the kettle"
      :o.goal==="check stove"?"smelled hot food":o.goal==="tend pan"?"saw an unattended pan":o.goal==="wipe stove"?"saw a spill":undefined;
    if (reason) world.changes.causes.set(id,reason);
    try {
      await tool.execute("personal-" + seed, { ...o.params, ...(line && { text: line }) });
      const events = world.record.slice(start).filter(e => e.agent === id);
      const event = events.find(e => e.kind === "verb");
      if (!event) throw Error("Missing personal verb for " + id + " " + o.verb);
      const shown = event.ok === true && choiceEntry(o, p.reasons, world.nameOf, world.placeOf(id)?.kind === "home" ? world.zoneOf(id) : undefined);
      if (shown) hooks.chose?.(id, shown);
      if (event.ok && o.pauseTask && world.activeTasks.get(id)?.taskId===o.pauseTask)
        hooks.interrupt?.(id,"paused to listen");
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
      next = now + (event.ok !== true ? 5 : speech ? o.goal === "moment/bye" ? 4 : speech.act === "part" || speech.act === "offer" ? 3 : speech.topic === "till" || speech.topic === "visit" ? 2 + seed % 3 : 7 + seed % 9
        : o.verb === "go" ? (world.changes.walks && walkingSecondsLeft(world,id) || 10) : o.verb === "wait" ? o.requiresSec ?? 24 + seed % 10 : 3 + seed % 7);
    } finally { world.changes.causes.delete(id); wakeSnap.delete(id); }
  }
  function dispatch(p: Proposal, at: number, reply?: Receipt) {
    acting = true;
    track(apply(p, at, reply).finally(() => { acting = false; }));
  }
  const drawAside=(tag:string)=>hash(key+"/"+tag)/4294967296;
  const habits=world.changes.things ? ownAsides(drawAside) : undefined;
  const aside=habits ?? asides(drawAside);
  let openingNow=false;
  let start=true,receipt:string|undefined;
  function step(at: number) {
    if (start) {
      start=false;
      openingNow=world.changes.opening && !!memory.pace && !world.sleeping(id)
        && !world.activeTasks.has(id) && !view.where(id).moving;
      if(memory.pace) { if(world.changes.burn) broughtFromHome(world,spec); else initialBag(world,spec,view.minute); }
    }
    if (fault) throw fault;
    if (project && !recordedProject) {
      world.log("personal-project",{...project});
      recordedProject = true;
    }
    if (life && !recordedLife) {
      world.log("personal-life",{...life});
      recordedLife = true;
    }
    // The voice sheet is part of the recording: a replay words every line from it and reads no file.
    if (memory.chat?.sheet && !recordedVoice) world.log("personal-voice", { ...memory.chat.sheet });
    recordedVoice = true;
    if (acting) return;
    const now = world.seconds(), askedTick = tick();
    const focus = memory.focus, workNow = world.activeTasks.get(id);
    if (focus && !world.sleeping(id)) {
      const visible = [...world.handles.keys()].filter(who => inReach(world, id, who));
      focus.notice(now, visible, world.of(id).heard, world.nameOf);
      memory.see(world, now, visible);
      const small = world.changes.free && !world.speech.inProgress(id).length && aside(now, workNow, hooks.needs(id)?.fatigue ?? 0, visible.map(who => ({ id: who, name: world.nameOf(who).split(" ")[0]! })));
      if (small && workNow) world.log("aside", { agent: id, action: small.action, ...(world.changes.glances && small.to && { to: small.to }), taskId: workNow.taskId, thing: workNow.prop, place: workNow.place, room: workNow.room });
    }
    if (workNow?.open && memory.own?.left(workNow, [...world.handles.keys()].filter(who => world.inSight(id, who)))) hooks.interrupt?.(id, OTHER_LEFT);
    if (pending) {
      const { proposal, result } = pending;
      if (!result || result.cutoff || (result.due ?? 0) > askedTick) return;
      if (focus && !options.personalReplay && proposal.option.speech?.act==="ask" && world.speech.inProgress(id).length) return;
      pending = undefined;
      dispatch(proposal, at, result);
      return;
    }
    if (world.sleeping(id) || walkingSecondsLeft(world, id) > 0) return;
    const here = view.where(id), me = world.of(id), mine = me.said.at(-1);
    const clash = mine && (mine.untilSec ?? 0) > now && world.changes.talk.includes("start together") ? memory.chat?.clash(world, now) : undefined;
    if (mine && clash) {
      // We began in the same moment. Whoever breaks off has said only the first words, and may begin again a little later.
      if (clash.stop) { mine.text = world.speech.cut(mine.line, mine.text, mine.untilSec ?? now); mine.untilSec = now; memory.chat?.memory.unsay(); next = now + 2 + hash(key + "/again/" + mine.line) % 5; }
      world.log("personal-stop", { agent: id, line: mine.line, to: clash.to, stopped: clash.stop, ...(clash.stop && { said: mine.text }), reasons: clash.reasons });
    }
    if (here.moving && !here.riding || (me.said.at(-1)?.untilSec ?? 0) > now || world.speech.inProgress(id).length) return;
    next ??= now + (openingNow ? 0 : memory.pace ? memory.pace.absorbed ? 0 : memory.pace.firstDelay : 2 + hash(key + "/first") % 26);
    // Somebody who gets on thinks of their stop at once. The next one can be theirs.
    const boarded = aboard(here.riding) ? here.riding.vehicle : undefined;
    if (boarded && boarded !== vehicle) next = Math.min(next, now + 1 + hash(key + "/" + boarded) % 3);
    vehicle = boarded;
    const moment = world.changes.moments && !!memory.moments?.due(world, now);
    const heard = me.heard.filter(l => !l.read && (l.untilSec ?? now) <= now);
    const received = world.changes.delivery && memory.talk?.thankWho(now);
    const offered = world.changes.delivery ? reachableOffers(world,id,!!workNow).length>0 : !workNow && world.offers.some(o => o.to === id && world.nextTo(id, o.from) && (!focus || !handsFull(me, o.item)));
    const attention = world.changes.rules>=8 ? memory.calls?.notice(world) : undefined;
    const addressed = attention?.line ?? heard.find(l => l.called && !l.toward && l.band === "clear" && ((memory.talk ? conversationTopic : topicOf)(l.text) || (world.changes.rules>=12 && /^Food is ready[.!]/i.test(l.text)) || memory.hearsTalk(world, l.text)));
    if (focus && !moment && addressed && now - (addressed.untilSec ?? 0) < focus.delay(addressed, workNow)) return;
    const sound=memory.kitchen?.pending(world);
    const clicked=sound && now>=sound.at+(sound.strength==="clear"?1:3);
    const odor=focus && scent(world,id);
    const till=world.changes.rules>=15 && me.tillNotices?.at(-1)?.payment;
    const sale=!!till && receipt!==till;
    const called = sale || (odor && now>odor.at) || clicked || offered || !!addressed || !!focus && heard.some(l => l.called && !l.toward && l.band === "clear" && l.speaker && memory.expects(world, l.speaker, now));
    const atPost = !here.riding && !!waitingAt && waitingAt === world.placeOf(id)?.id && world.placeOf(id)?.kind !== "home";
    const onTime = spec.day?.some(l => l.at === view.minute && l.to !== here.place);
    const working = world.activeTasks.has(id);
    // Continue a physical activity or a watch at the post. A fresh address can still interrupt it.
    const thought = focus && now >= next && (received && inReach(world,id,received) || world.changes.counter && memory.serves?.(now) || focus.thought(now, workNow) || memory.chat?.looksUp(workNow, now) || working && memory.nextSip(world));
    const still = !thought && !called && !onTime && !memory.oweItem(now) && (working || atPost && now - waitingSince < (memory.own?.stands?.(waitingSince) ?? 900) && !heard.length);
    // A moment for a word wakes a person for that word alone.
    const early = still || now < next && !called && !(world.changes.rules>=14 && onTime);
    if (early && !moment) return;
    const seed = structuredActionSeed(key + "/choice", turn + 1);
    me.waitingFor = undefined;
    if (till) receipt=till;
    const input = memory.observe(world, view, hooks.needs(id));
    if (openingNow) {
      openingNow=false;
      if (!called && !onTime && !input.departing && !input.busy && !input.cue) {
        const first=opening(input,key);
        if (!first.ongoing) {
          world.log("personal-opening",{agent:id,...first});
          next=first.readyAt;
          return;
        }
        input.legal=first.ongoing;
        input.options=first.ongoing.length;
        world.log("personal-opening",{agent:id,continuing:first.ongoing.map(o=>o.goal)});
      }
    }
    const up = world.changes.free && working && (moment && memory.moments?.wanted(world) ? "a customer came" : memory.stirs?.(input, workNow, memory.own?.calls()));
    if (up) { hooks.interrupt?.(id, up); next = now + 2; return; }
    const { chosen, version, ranked } = personalChoice(input, seed, settings, world.changes.exact);
    if (early && !chosen.option.goal.startsWith("moment/")) return;
    const { legal, ...facts } = input, { option, reasons } = chosen, speech = option.speech;
    if (focus && option.verb === "wait" && (working || input.waitingForReply)) {
      if (input.call || input.kitchenCue || input.stove) world.log("personal-attention",{agent:id,...(input.call && {call:input.call}),...(input.kitchenCue && {kitchenCue:input.kitchenCue}),...(input.stove && {stove:input.stove}),decision:"continue",reasons});
      // Rule "talk in light acts": a word that I weighed in an act and did not say is part of the record, with what silence was worth to me.
      const word = workNow && world.changes.talk.includes("talk in light acts") && ranked.find(r => r.option.talk && r.option.speech && !r.option.speech.source);
      if (word) world.log("personal-silent", { agent: id, act: workNow.action, silent: chosen.score, word: word.score, line: word.option.speech?.expression?.talk?.line, to: word.option.speech?.listener });
      next = now + (working ? 5 : 2);
      return;
    }
    turn++;
    const tape = { version:options.recordedRules ? "personal-v"+options.recordedRules : version, seed, goal: option.goal, legalDigest: legalDigest(legal), facts, reasons, askedTick, beat: at,
      ...(option.session && { session: option.session }),
      ...(speech?.expression && { expression: speech.expression }),
      ...(speech && { speechAct: speech.act, listener: speech.listener, topic: speech.topic, ...(speech.fact && { fact: speech.fact }) }) };
    const proposal = { option, reasons, tape, seed, place: meetingPlace(here) };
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
    id, step, clock:sections({aside:habits?.clock,memory:memory.clock,actor:checkpoint({},()=>({
      next,turn,waitingAt,waitingSince,vehicle,receipt,reached:[...visitPlan(world,spec,view).reached],
    }),state=>{
      ({next,turn,waitingAt,waitingSince,vehicle,receipt}=state);
      world.of(id).reached=state.reached;
      start=false;
    })}),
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
    clocks: new Map(people.map(person=>[person.id,person.clock])),
    step(at: number) { for (const person of people) person.step(at); },
    blocked(id: string, why: string) { people.find(p => p.id === id)?.blocked(why); },
    async idle(final: boolean) {
      if (final) for (const person of people) await person.finish();
      for (const person of people) person.check();
    },
  };
}
