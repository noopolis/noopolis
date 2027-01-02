import { travelFeedback } from "./society-travel.ts";
import { channelTargets } from "./society-channels.ts";
import { tillNotices } from "./society-counter-memory.ts";
import { observedView, type WorldObservation } from "./society-observation.ts";
import { staleSpeech } from "./society-walking-party.ts";
import { networkName, paymentsSince, phoneRoom as roomOf, placeRoom, reachableNetworks, tillOf, wakeParts, type Holding, type LiveEdit } from "@noopolis/model";
import { bodyPrompt, goOrWait, mechanicalAction, narratorPrompt, narratorSystem, placeName, type AgentMindSpec, type BodyAction, type BodyGo, type Whereabouts } from "./society-bodies.ts";
import { addMemory, agentMemory, allBanks, memoryLedgerText, openBanks } from "./society-memory.ts";
import { runCapture } from "./society-capture.ts";
import { seedPeople } from "./society-seed.ts";
import { bodyTurns, handlingPace, paceHandling } from "./society-handling-pace.ts";
import { modelSource, roomWindow, type ModelSource } from "./society-models.ts";
import { promptFor, type AgentLoop, type AgentTool, type PiSession, type RunFile, type RunModel, type SocietyModule, type StreamFn } from "./society-payload.ts";
import { inWorld } from "./in-world.ts";
import { runRooms } from "./society-networks.ts";
import { spokenLine } from "./society-talk-line.ts";
import type { Council } from "./society-council.ts";
import { lineRecords } from "./society-lines.ts";
import { replyText, turnSeen } from "./society-turn-trace.ts";
import { sceneCast } from "./society-scene.ts";
import { createTalkBridge, inFlight, unreadNews } from "./society-talk-bridge.ts";
import { createCognitionBridge, type CognitionFeedEntry } from "./society-cognition-bridge.ts";
import type { SocietyOptions } from "./society-options.ts";
import type { Morning } from "./personal-morning-types.ts";
import type { PersonalParts } from "./personal-parts.ts";
import { createSleepBridge } from "./society-sleep-bridge.ts";
import { createAutonomy } from "./society-autonomy.ts";
import { boardingStop } from "./society-continuity.ts";
import { clockSec, createCompanionSync, holdNote } from "./society-companions.ts";
import { observeTaskEnd } from "./society-tasks.ts";
import { decisionReceipt, logWake, sensedSituation } from "./society-turn-evidence.ts";
import { hasPhone, textComposer, type TextObserver } from "./society-phone.ts";
import { verbTools } from "./society-verbs.ts";
import { atNames, createWorld, worldPlace } from "./society-world.ts";
import { agentHistory, type AgentHistory, type Decision, type HistoryMessage } from "./society-history.ts";
import { modelCalls, type ModelCallWho } from "./society-model-calls.ts";
import { readRecords, recordAt, type RecordsCursor } from "./society-records.ts";
import { bankErrand, shopErrand } from "./society-use.ts";
import { payroll } from "./society-wages.ts";
import { mechanicalDress } from "./society-clothing.ts";
import { restoreWallets } from "./society-wallets.ts";
import { liveMoney } from "./branch-live-money.ts";
import { trackHoldings } from "./society-loadout.ts";
import { meetingPlace, type Transit } from "./society-transit.ts";
import type { SocietyEvent } from "./society-events.ts";
export const WORLD_RECORD = "organization/raw/noopolis/world.jsonl";
export type { SocietyEvent, SocietyOptions, AgentHistory, BodyGo, Decision, HistoryMessage, WorldObservation };
/** One run. Only people who decide for themselves need `parts` (personal-parts.ts), so a page without them never loads that code. */
export async function createSociety(mind: SocietyModule, options: SocietyOptions, parts?: PersonalParts, morning?: Morning, warming = false) {
  const { agents, post, networks = [], packages = [] } = options, personal = options.mindConfig?.personal;
  if (personal && !parts) throw Error("This run has no code for people who decide for themselves.");
  const sources = new Map<string, Promise<ModelSource>>();
  function sourceOf(run: RunModel) {
    const existing = sources.get(run.ref);
    if (existing) return existing;
    const source = modelSource(mind, run, { agents, places: options.places, submitted: (id, text, match) => world.submitted(id, text, match),
      targets: id => run.source === "endpoint" && run.structuredActions ? channelTargets(world, id, networks) : world.targets(id) }, options.local);
    sources.set(run.ref, source);
    return source;
  }
  const keys = [...Object.values(options.models), options.narrator].flatMap((run) => (run && "key" in run && run.key ? [run.key] : []));
  const autonomyRef: { current?: ReturnType<typeof createAutonomy> } = {};
  const wakeAgent = (id: string, reason = "signal"): void => { autonomyRef.current?.wake(id, reason, Math.max(0, beat - 1)); };
  const { transport, nets, phoneRooms: roomsOf } = runRooms(mind, agents.map((agent) => agent.id), options.places, networks, (message) => {
    const spot = message.room.startsWith(placeRoom("")) ? world.of(message.agent).spot : undefined;
    if (!stopped && !world.sleeping(message.agent)) post({ kind: "message", ...message, tick: view.tick ?? 0, time: view.time, ...(spot && { spot }) });
  }, { onWake: w => { if (w.room !== roomOf(w.sender, w.recipient) || hasPhone(world, w.recipient)) wakeAgent(w.recipient, "a message"); }, handles: atNames(agents), tick: () => view.tick ?? 0 });
  const flight = inFlight(), turns = bodyTurns(flight.track);
  const transcript = (agent: string, place: string, text: string): void => {
    void flight.track(transport.send({ from: { type: "agent", id: agent }, target: { kind: "room", room_id: placeRoom(place) }, parts: [{ kind: "text", text }] }, { token: agent + "-token" })).catch(() => undefined);
  };
  let observed: WorldObservation | null = null, positions = new Map<string, Whereabouts>(), transit: Transit | undefined;
  const view = observedView(options, () => observed, id => positions.get(id) ?? { moving: false }, () => transit);
  const leaveAt = (id: string, stop: string, to?: string): void => {
    const spec = agents.find((agent) => agent.id === id);
    if (!stopped && spec) post({ kind: "act", agent: id, body: spec.body, text: "gets off at " + stop, reason: "its own decision", beat, time: view.time, go: { action: "leave", ...(to && { to }), act_id: "mind-" + id + "-leave-" + beat } });
  };
  const onSpot = (agent: string, place: string, room: string, onBed = false): void => {
    if (!stopped) post({ kind: "spot", agent, place, room, ...(onBed && { onBed }) });
  };
  const onCognition = (agent: string, entry: CognitionFeedEntry): void => {
    if (!stopped) post({ kind: "cognition", agent, time: view.time, tick: view.tick ?? 0, entry });
  };
  const cognition = createCognitionBridge({
    onCognition, mind, agents, homes: options.places.filter((p) => p.kind === "home").map((p) => p.id), seed: options.seed, view,
    world: () => world, mindConfig: options.mindConfig, track: flight.track,
    askS2: (spec) => { const run = options.models[spec.id]; return run ? (s, p) => lineOn(run, s, p, { purpose: "deliberation", agent: spec.id }) : null; },
  });
  const sleepBridge = createSleepBridge({
    onSpot, mind, agents, seed: options.seed, view, world: () => world, track: flight.track,
    askDream: (spec) => { const run = options.models[spec.id]; return run ? (s, p) => lineOn(run, s, p, { purpose: "dream", agent: spec.id }) : null; },
    dreamsEnabled: (id) => !personal && cognition.featuresOf(id).dreams, dreamFraming: cognition.dreamFraming, onDreamDelivered: cognition.onDream,
    onSleep: (agent, asleep, place) => { if (!stopped) post({ kind: "sleep", agent, asleep, ...(place && { place }) }); },
    onWake: (id, why) => { wakeAgent(id, why); }, onFailed: (error) => state(scrub(error)),
  });
  const world = createWorld({
    ...(morning?.moves && {morningMoves:morning.moves}), ...(morning?.market && {market:morning.market}), onTaskSignal:post, ...(options.recordedRules || !personal ? {recordedRules:options.recordedRules ?? 11} : {}),
    seed: options.seed, shelf: cognition.shelf, onSpot, agents, places: options.places.map((place) => worldPlace(place, packages)), view, packages,
    wake: (id, why) => { wakeAgent(id, why); }, clothing: options.clothing, isAsleep: sleepBridge.isAsleep, onArouse: sleepBridge.arouse,
    onHeard: ({ agent, speaker, who, band, text }) => {
      if (!stopped) post({ kind: "heard", agent, as: speaker ?? who, band, text, time: view.time, ...(view.tick !== undefined && { tick: view.tick }) });
    },
  });
  if(morning?.food) parts?.loadFood(world,cognition.pantry,morning.food,morning.startMinute);
  const moved=warming && parts?.trackPortable(world), autonomy = createAutonomy({ mind, world, view, transport, networks, agents, seed: options.seed, startDate: options.startDate, track: flight.track,
    onTaskEnd: observeTaskEnd(world, post, onCognition, cognition.onUse, cognition.finishPantry, cognition.inspectPantry) });
  autonomyRef.current = autonomy;
  const watch = modelCalls((kind, fields) => records.model({ minute: view.minute, time: view.time, tick: view.tick ?? 0, kind, ...fields }), () => view.tick ?? 0);
  const capture = runCapture(mind, options.seed, keys, options.captureTraining);
  const { run: moneyRun, save: saveWallets } = await restoreWallets(morning?.market ? undefined : options.savedProject, world, capture.runId, morning?.market?.nextPayment);
  const payday = payroll(world, (staff, text) => {
    const spec = agents.find((agent) => agent.id === staff);
    if (!stopped && spec) post({ kind: "act", agent: staff, body: spec.body, text, reason: "payday", beat, time: view.time });
  });
  const holdings = trackHoldings(world, !!options.clothing);
  saveWallets(holdings, 0);
  const shareWorn = (): void => { for (const change of holdings.worn()) if (!stopped) post({ kind: "worn", ...change }); };
  const snapshotHoldings = (): void => { holdings.note(); saveWallets(holdings, view.tick ?? 0); shareWorn(); };
  const decided = new Map<string, BodyAction>(), seenInspects = new Set<string>();
  const wakeSnap = new Map<string, { place?: string | undefined; simSec?: number | undefined }>();
  const homeOf = new Map(agents.map((agent) => [agent.id, agent.home])), autonomous = new Set(agents.filter(a => personal || a.body === "llm").map(a => a.id));
  const castPeople = (options.residents ?? agents).map((person) => ({ ...person, home: homeOf.get(person.id) }));
  const cast = (id: string): string => sceneCast(world, castPeople, id, agent => autonomy.tasks.current(agent)?.action ?? view.where(agent).activity);
  const sessions = new Map<string, { session: PiSession; loop: AgentLoop; wake: { current: string }; base: AgentTool[] }>();
  const writing = textComposer(world, options.seed, flight.track, error => state(scrub(error)), autonomy.tasks,
    event => { if (!stopped) post(event); });
  const sawText: TextObserver = (from, to, text) => { cognition.rememberDialog(to, world.nameOf(from) + ' texted: "' + text + '"'); cognition.onPhone(to, text); };
  const makeVerbs = (spec: AgentMindSpec, step: { context?: Parameters<StreamFn>[1]; reply: string; round: number },
    extra: Pick<import("./society-verbs.ts").VerbOptions, "pace" | "personalChoice" | "sessionLength">) => verbTools({
      ...extra, mind, world, transport, networks, compose: writing.start, phoneRoom: roomOf, modelRound: () => step.round,
      goPlace: (id, to, companionIds) => holdNote(companions.requestGo(id, to, placeName(view, to), companionIds, clockSec(view)), placeName(view, to), world.nameOf),
      followTarget: (id, guest) => companions.followTarget(id, guest),
      board: (id, line, name) => { const stop = personal && !world.changes.stops ? undefined : boardingStop(world, spec, view, line);
        decided.set(id, { kind: "board", line, ...(stop && { stop }), text: "walks to the stop for the " + name, reason: "its own decision" }); },
      leave: leaveAt,
      acted: (id, text) => { cognition.remember(id, text); if (!stopped) post({ kind: "act", agent: id, body: spec.body, text, reason: "its own decision", beat, time: view.time }); },
      said: (id, place, text, manner, heardDetails) => {
        const passing = place.startsWith("passing:");
        world.speech.dialogue(id, text, heardDetails, cognition.rememberDialog);
        if (!passing) transcript(id, place, text);
        if (heardDetails && !passing) bridge.onSaid(id, place, text, heardDetails);
        const where = passing ? place.slice("passing:".length) : placeName(view, place);
        records.trace({ agent: id, place, time: view.time, beat, said: text, asks: [{ who: spec.name, ...turnSeen(step.context), reply: step.reply }], pushes: [], winner: "", turnedDown: [] });
        if (!stopped) post({ kind: "say", agent: id, place, where, text, beat, time: view.time, ...manner, reason: "its own decision" });
      },
      wake: (id, why) => { wakeAgent(id, why); },
      sawText, phoned: (from, to, text) => { cognition.rememberDialog(from, 'texted ' + world.nameOf(to) + ': "' + text + '"'); bridge.onPhone(from, to); },
      handed: (from, to, item) => bridge.onHand(from, to, item),
      onSpot,
      interruptTask: autonomy.tasks.interrupt, checkHomeAction: writing.occupied, reservePantry: cognition.reservePantry, inspectPantry: cognition.inspectPantry,
      onHomeAction: ({ agent, action, durationSec, prop, ...details }) => {
        if (stopped || (!personal && spec.body !== "llm")) return;
        autonomy.startTask(agent, action, durationSec, Math.max(0, beat - 1), { ...details, prop });
        if (!details.resumedFrom || !world.changes.posts) post({ kind: "home-action", agent, action, durationSec, prop, ...details });
        onCognition(agent, { kind: "task", title: prop, text: action + " (" + durationSec + "s)" });
      },
      onShopSense: cognition.onShopSense, onUse: cognition.onUse, onBlocked: cognition.onBlocked, onDoorShut: refusedLater,
      onSleep: sleepBridge.goToSleep, onCaffeine: sleepBridge.noteCaffeine, onPhoneArouse: sleepBridge.phoneArouse,
      onInspect: (id, memoryLine) => {
        const key = id + "|" + memoryLine;
        if (warming || seenInspects.has(key)) return;
        seenInspects.add(key);
        void flight.track(addMemory(mind, id, memoryLine)).catch(() => undefined);
      },
      staleSay: id => staleSpeech(wakeSnap.get(id), view, world.passingNear(id), id),
    }, spec.id);
  const llmSession = async (spec: AgentMindSpec) => {
    let open = sessions.get(spec.id);
    if (open) return open;
    const run = options.models[spec.id];
    if (!run) throw Error(spec.name + " has no model. Add one in Settings > Providers.");
    const source = await sourceOf(run);
    const wake = { current: spec.id + "-wake-0" };
    const step: { context?: Parameters<StreamFn>[1]; reply: string; round: number } = { reply: "", round: 0 };
    const stream = watch(source.stream(spec) ?? mind.streamSimple, { purpose: "body", agent: spec.id }, run, () => step.round);
    const pace = handlingPace(run, world, spec.id, (id, tick) => { snapshotHoldings(); return turns.wait(id, tick); }, () => observed?.tick === undefined ? Infinity : view.simSecondsPerTick ?? 1);
    const verbs = makeVerbs(spec, step, { pace });
    const contacts = agents.filter((agent) => agent.id !== spec.id).map((agent) => agent.name + " @" + (world.handles.get(agent.id) ?? agent.id)).join(", ");
    const bank = agentMemory(mind, spec.id);
    const base = run.source === "endpoint" ? verbs : [...verbs, ...bank.tools];
    const session = new mind.Session({
      getApiKey: () => source.key || "none", model: source.model,
      streamFn: paceHandling(mind, run, pace, (model, context, settings) => { step.context = context; step.round++; return stream(model, context, settings); }),
      systemPrompt: bodyPrompt(spec, contacts, cognition.systemHint(spec), run.source === "endpoint" && !!run.structuredActions),
      tools: base,
      cwd: "browser:/workspaces/" + spec.id,
    });
    session.subscribe((event) => { if (event.type === "message_end" && event.message?.role === "assistant") step.reply = replyText(event.message.content); });
    const openDreamSession = async (): Promise<PiSession> =>
      new mind.Session({ getApiKey: () => source.key || "none", model: source.model, tools: bank.tools,
        streamFn: watch(source.stream(null) ?? mind.streamSimple, { purpose: "dream", agent: spec.id }, run), cwd: "browser:/workspaces/" + spec.id });
    open = { wake, base, session, loop: capture.agent(spec.id, session, bank, openDreamSession) };
    sessions.set(spec.id, open);
    return open;
  };
  const lineOn = async (run: RunModel, systemPrompt: string, prompt: string, who: ModelCallWho): Promise<string> => {
    const source = await sourceOf(run), streamFn = watch(source.stream(null) ?? mind.streamSimple, who, run);
    return promptFor(new mind.Session({ getApiKey: () => source.key || "none", model: source.model, streamFn, tools: [], systemPrompt }), prompt);
  };
  const narratorLine = async (agent: string, systemPrompt: string, prompt: string): Promise<string> => {
    if (!options.narrator) throw Error("The narrator voice needs a model. Add one in Settings > Providers.");
    return lineOn(options.narrator, systemPrompt, prompt, { purpose: "narrator", agent });
  };
  // LLM bodies speak via their own `say` verb; mechanical bodies with inner parts or voice use roomTalk / councils.
  const talkModel = (spec: AgentMindSpec): RunModel | null =>
    personal || spec.body === "llm" ? null : spec.parts?.length ? options.models[spec.id] ?? options.narrator : spec.voice ? options.narrator : null;
  const records = lineRecords();
  let beat = 0, stopped = false, paused = false;
  /** The answer comes after the act, from the city or from a shut door. */
  const refusedLater = (id: string, why: string) => { cognition.onBlocked(id, why); if (local) local.blocked(id, why); };
  const travel = travelFeedback(world, view, refusedLater), { last } = travel;
  const state = (note: string, agent?: string): void => post({ kind: "state", phase: stopped ? "idle" : "running", note, ...(agent && { agent }) });
  const scrub = (error: unknown): string => {
    const text = error instanceof Error ? error.message : String(error);
    return keys.reduce((scrubbed, key) => scrubbed.split(key).join("[redacted]"), text);
  };
  // `place`: where the speaker stood when it chose the act; its line joins that place's room, said as it set off.
  const narrate = async (spec: AgentMindSpec, action: BodyAction, at: number, from: string, place: string | undefined): Promise<void> => {
    const system = narratorSystem(spec), prompt = [narratorPrompt(view.time, spec, from, action), cast(spec.id)].filter(Boolean).join("\n"), time = view.time;
    const said = await narratorLine(spec.id, system, prompt);
    const line = inWorld(spokenLine(said, spec.name));
    if (stopped || !line || world.sleeping(spec.id)) return;
    records.trace({ agent: spec.id, place: from, time, beat: at, said: line, asks: [{ who: "Narrator", system, prompt, reply: said }], pushes: [], winner: "", turnedDown: [] });
    post({ kind: "voice", agent: spec.id, text: line, beat: at, time });
    if (place) transcript(spec.id, place, line);
  };
  const acted = (spec: AgentMindSpec, action: BodyAction, at: number, tag = ""): void => {
    if (last.get(spec.id) === action.text) return;
    last.set(spec.id, action.text);
    const place = view.where(spec.id).place ?? view.where(spec.id).to, from = placeName(view, place);
    const go = travel.submit(spec, action, "mind-" + spec.id + "-" + tag + at);
    post({ kind: "act", agent: spec.id, body: spec.body, text: action.text, reason: action.reason, beat: at, time: view.time, ...(go && { go }) });
    if (!personal && spec.voice && !world.sleeping(spec.id)) void flight.track(narrate(spec, action, at, from, place)).catch((error: unknown) => state(scrub(error)));
  };
  // Two who walk together leave at once. Inside its own turn the decision is kept too, and `last` stops it going out twice.
  const companions = createCompanionSync({ world, view, wake: (id, why) => { world.notify(id, why + "."); }, dispatchGo: (id, to, atOnce, withIds) => {
    const spec = agents.find((agent) => agent.id === id), action: BodyAction = { kind: "go", to, ...(withIds?.length && { with: [...withIds] }), text: "walks to " + placeName(view, to), reason: "its own decision" };
    cognition.remember(id, "tries to go to " + placeName(view, to) + (withIds?.length ? " with " + withIds.map(world.nameOf).join(", ") : ""));
    last.delete(id); if (wakeSnap.has(id)) decided.set(id, action);
    if (atOnce && spec && !stopped) acted(spec, action, beat, "together-");
  } });
  const think = async (spec: AgentMindSpec, at: number): Promise<void> => {
    const open = await llmSession(spec);
    open.wake.current = spec.id + "-wake-" + at;
    state("thinking", spec.id);
    try {
      const here = view.where(spec.id);
      const me = world.of(spec.id);
      me.waitingFor = undefined;
      const reach = reachableNetworks(networks, { id: spec.id, items: me.items }, here);
      const news = await unreadNews(transport, world, spec.id, reach, sawText);
      const healthText = bridge.health(spec.id);
      companions.onTurnStart(spec.id);
      const typing = writing.status(spec.id), sales = tillNotices(me);
      if (typing) me.notes.push(typing);
      const parts = wakeParts(world.wakeInput(spec.id, { reach: reach.map((n) => networkName(n) + (n.how === "item" ? " (" + (n.item ?? "phone") + ")" : "")), ...news }));
      me.notes = [];
      world.kitchen.heard.delete(spec.id);
      const { componentLines, coalaMemories } = await cognition.prepareWake(spec, {
        sleepText: sleepBridge.describe(spec.id), healthText, ...sensedSituation(parts, world, spec, view, autonomy.wakeTiming(spec.id, at)?.source === "pause"),
      });
      const presented = await autonomy.enrichWake(spec, parts, cast(spec.id), healthText, componentLines, coalaMemories, news.phoneLines);
      const ask = autonomy.formatDeltaWake(spec, parts, healthText, roomWindow(options.models[spec.id]));
      news.present();
      logWake(world, spec.id, at, ask, presented, view, autonomy.wakeTiming(spec.id, at), sales);
      decided.delete(spec.id);
      wakeSnap.set(spec.id, { place: meetingPlace(here), simSec: view.simTimeSec });
      const beforeRecord = world.record.length;
      const reply = (await open.loop.wake({ id: open.wake.current, kind: "schedule", text: ask })).text.trim();
      const recent = world.record.slice(beforeRecord).filter((entry) => entry.agent === spec.id);
      autonomy.recordTurn(spec.id, at, recent, me.waitingFor, presented.length > 0);
      const { choice, text, outcome } = decisionReceipt(recent, reply, decided.get(spec.id));
      world.log("decided", { agent: spec.id, beat: at, text, outcome,
        ...(recent.some(e => e.kind === "reconsider") && { reconsidered: true }) });
      if (choice && !stopped && !world.sleeping(spec.id)) acted(spec, choice, at);
    } finally {
      wakeSnap.delete(spec.id);
      const went = decided.get(spec.id); companions.onTurnDone(spec.id, went?.kind === "go" ? went.to : undefined);
      snapshotHoldings(); state("thought", spec.id);
    }
  };
  const localModel = [...Object.values(options.models), options.narrator].some((run) => run?.source === "browser");
  const responders = new Set(options.contagion?.responders ?? []);
  const bridge = createTalkBridge({
    mind, seed: options.seed, track: flight.track, agents, world, view, records, contagion: options.contagion, startDate: options.startDate, focusPlace: options.focusPlace, localModel, councilMode: options.councilMode, cast, transcript,
    speak: (spec) => { const run = talkModel(spec); return run && ((system, prompt, part) => flight.track(lineOn(run, system, prompt, part ? { purpose: "council", agent: spec.id, part } : { purpose: "talk", agent: spec.id }))); },
    onSay: (agent, place, where, text, at, time) => { if (!stopped) post({ kind: "say", agent, place, where, text, beat: at, time }); },
    onCouncil: (council) => { if (!stopped) post({ kind: "council", agent: council.agent, council }); },
    onInner: (agent, at, step) => { if (!stopped) post({ kind: "inner", agent, beat: at, step }); },
    onAct: (agent, body, text, reason, go) => { if (!stopped) post({ kind: "act", agent, body, text, reason, beat, time: view.time, ...(go && { go }) }); },
    onWake: (id, why) => { wakeAgent(id, why); }, onFailed: (error) => state(scrub(error)),
  });
  const dress = (spec: AgentMindSpec, at: number): void => {
    if (!options.clothing) return;
    const change = mechanicalDress(world.placeOf(spec.id)?.setup, world.of(spec.id).clothes, view.weather, options.clothing, { seed: options.seed, id: spec.id, rules: spec.rules });
    if (!change) return;
    const done = world.dress(spec.id, change.dress, change.thing);
    const text = /^You (put on|take off) /.test(done) && done.replace(/^You put/, "puts").replace(/^You take/, "takes").replace(/\.$/, "");
    if (text && !stopped) post({ kind: "act", agent: spec.id, body: spec.body, text, reason: "the dress rule", beat: at, time: view.time });
  };
  const local = personal && parts?.personalRuntime({ options, settings: personal, world, view, needs: cognition.needs, model: records.model,
    track: flight.track, wakeSnap, decided, acted, chose: onCognition, interrupt:autonomy.tasks.interrupt,
    verbs: (spec, tape, sessionLength) => makeVerbs(spec, { reply: "", round: 1 }, { personalChoice: tape, ...(sessionLength && { sessionLength }) }) });
  const busy = new Set<string>();
  const tick = (): void => {
    if (stopped || paused || !observed) return;
    const at = beat;
    beat += 1; companions.flush(clockSec(view));
    if (local) { local.step(at); bridge.step(at); snapshotHoldings(); return; }
    for (const spec of agents) {
      if (spec.body === "mechanical" && !responders.has(spec.id)) {
        const errand = (id: string, text: string): void => { if (!stopped) post({ kind: "act", agent: id, body: spec.body, text, reason: "its errand", beat: at, time: view.time }); };
        if (bridge.mustIsolate(spec.id)) { acted(spec, goOrWait(spec, view, spec.home, "strict home isolation"), at); } else {
          if (!bankErrand(world, spec, at, options.seed, errand)) shopErrand(world, spec, at, options.seed, errand);
          dress(spec, at);
          acted(spec, mechanicalAction(spec, view, at, options.seed), at);
        }
      }
    }
    for (const spec of autonomy.selectWakes(at, busy)) {
      busy.add(spec.id);
      void turns.run(spec.id, () => think(spec, at)).catch((error: unknown) => {
        if (!stopped) world.log("decided", { agent: spec.id, beat: at, outcome: "error" });
        state(scrub(error), spec.id);
      }).finally(() => busy.delete(spec.id));
    }
    bridge.step(at);
    snapshotHoldings();
  };
  if (!warming) await seedPeople(mind,options,state,scrub);
  const timer = options.beatMs > 0 ? setInterval(tick, options.beatMs) : null;
  state("started");
  return {
    snapshot: () => ({people: warming && local && parts ? parts.collectMorning(world,local.clocks,cognition.budget,sleepBridge.sleep.stateOf) : [], moves: moved ? moved() : [], ...(warming && parts && {food:parts.saveFood(world,cognition.pantry),market:parts.saveMarket(world)})}),
    observe(next: WorldObservation): void {
      const first = !observed, was = observed?.civic, before = new Map(agents.map((agent) => [agent.id, world.of(agent.id).place]));
      observed = next;
      if (next.buildings) for (const [p, b] of Object.entries(next.buildings)) { const wp = world.places.get(p); if (wp && !wp.building) wp.building = b; }
      positions = new Map(next.agents.map(a => [a.id, autonomous.has(a.id) ? { ...a, activity: undefined } : a]));
      // A rule or a group meeting that starts or stops asking something of a mind wakes it at once.
      for (const spec of agents) if (spec.body === "llm" && (was?.home[spec.id] !== next.civic?.home[spec.id]
        || was?.meet?.[spec.id]?.text !== next.civic?.meet?.[spec.id]?.text
        || Object.keys(was?.closed ?? {}).join() !== Object.keys(next.civic?.closed ?? {}).join())) wakeAgent(spec.id, "civic");
      transit = next.transit ?? transit;
      const tickNow = next.tick ?? 0;
      world.clock(tickNow);
      travel.settle(next.travel, companions.refused);
      if (first) { world.settle(before, first); if (morning) parts?.settleMorning(world, morning, sleepBridge.sleep.restore, post); }
      sleepBridge.step();
      if (!first) world.settle(before);
      if (first && morning && local) parts?.restoreMorning(world,local.clocks,morning,cognition.restoreBudget,post);
      writing.advance();
      autonomy.advanceTasks(beat);
      cognition.step();
      companions.flush(clockSec(view));
      const beforePay = world.record.length;
      if (!stopped) payday(next.minute, tickNow);
      if (world.record.length !== beforePay) { holdings.note(); saveWallets(holdings, view.tick ?? 0); }
      for (const spec of agents) {
        const now = world.placeOf(spec.id);
        if (first || !now || now.id === before.get(spec.id) || stopped) continue;
        cognition.onArrive(spec.id, now.id, now.name);
        const text = now.setup.space === "vehicle" ? "rides the " + now.name : "arrives at " + now.name;
        post({ kind: "act", agent: spec.id, body: spec.body, text, reason: "the walk ended", beat, time: view.time });
      }
      if (first) tick(); else if (!paused && !stopped) turns.advance(tickNow);
    },
    pause(on: boolean): void { paused = on; if (!on && !stopped) turns.advance(view.tick ?? 0); },
    /** Runs one beat now, as the timer would: nothing while stopped, paused or before the first observation. */
    step: tick,
    async idle(final = false) { if (final) turns.close(); await flight.idle(); await local?.idle(final); },
    holding(agentId: string, tick?: number): { holding: Holding; tick: number } | null {
      if (!holdings.has(agentId)) return null;
      const holding = tick === undefined ? holdings.now(agentId) : holdings.at(agentId, tick);
      return holding ? { holding, tick: tick ?? view.tick ?? 0 } : null;
    },
    till(placeId: string): number | null { return world.accounts.get(tillOf(placeId))?.balance ?? null; },
    edit(agentId: string, edit: LiveEdit): Holding {
      if (!holdings.has(agentId)) throw Error("This agent is not in the run.");
      const holding = holdings.edit(agentId, edit);
      saveWallets(holdings, view.tick ?? 0); shareWorn();
      return holding;
    },
    stop(): void { stopped = true; turns.close(); if (timer !== null) clearInterval(timer); state("stopped"); },
    councils: (agentId: string): Council[] => records.councils(agentId),
    line: records.line,
    files: async (emit?: (file: RunFile) => Promise<void>) => [...await capture.files([...sessions.keys()], allBanks().filter((id) => agents.some((agent) => agent.id === id && agent.body === "mechanical")), emit), { path: WORLD_RECORD, text: world.record.map((entry) => JSON.stringify(entry)).join("\n") + "\n" }],
    privateCaptureFiles: () => capture.privateFiles(records.calls, agents.flatMap((agent) => records.councils(agent.id))),
    history: (agentId: string): Promise<AgentHistory> => agentHistory(agentId, [...roomsOf(agentId), ...nets.filter((net) => net.members.includes(agentId))], transport, world.record),
    records: async (cursor: RecordsCursor) => ({ run: capture.runId, ...await readRecords({ record: world.record, calls: records.calls, agents: openBanks(),
      ledger: (id, name) => (name === "causal" ? capture.read(id, "telemetry/causal.jsonl") : memoryLedgerText(mind, id)) }, cursor) }),
    payments: (from: number) => ({ run: moneyRun, banking: packages.includes("banking"), ...paymentsSince(world.record, from) }),
    money: () => liveMoney(world, agents.map((agent) => agent.id), view.tick ?? 0, moneyRun),
    record: (at: number, list: "world" | "calls" = "world") => ({ run: capture.runId, entry: recordAt(list === "calls" ? records.calls : world.record, at) }),
  };
}
