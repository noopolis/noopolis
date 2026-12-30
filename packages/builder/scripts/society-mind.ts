import { staleSpeech } from "./society-walking-party.ts";
import { networkName, paymentsSince, phoneRoom as roomOf, placeRoom, reachableNetworks, tillOf, wakeParts, type AttachedBundle, type CivicView, type Clothes, type ContagionConfig, type DressRules, type Holding, type LiveEdit, type NetworkSpec, type WeatherNow } from "@noopolis/model";
import { bodyPrompt, goOrWait, mechanicalAction, narratorPrompt, narratorSystem, placeName, type AgentMindSpec, type BodyAction, type BodyGo, type MindPlace, type Whereabouts, type WorldView } from "./society-bodies.ts";
import { addMemory, agentMemory, memoryLedgerText, openBanks } from "./society-memory.ts";
import { runCapture } from "./society-capture.ts";
import { browserMarks, plantSeed, type SeedMarks } from "./society-seed.ts";
import { modelSource, type LocalAsk, type ModelSource } from "./society-models.ts";
import { promptFor, type AgentLoop, type AgentTool, type PiSession, type RunModel, type SocietyModule, type StreamFn } from "./society-payload.ts";
import { inWorld } from "./in-world.ts";
import { runRooms } from "./society-networks.ts";
import type { InnerStep } from "./society-talk.ts";
import { spokenLine } from "./society-talk-line.ts";
import type { Council } from "./society-council.ts";
import { lineRecords } from "./society-lines.ts";
import { replyText, turnSeen } from "./society-turn-trace.ts";
import { sceneCast, type ScenePerson } from "./society-scene.ts";
import { createTalkBridge, inFlight, unreadNews } from "./society-talk-bridge.ts";
import { createCognitionBridge, type CognitionFeedEntry } from "./society-cognition-bridge.ts";
import type { MindConfigInput } from "./society-mind-config.ts";
import { createSleepBridge } from "./society-sleep-bridge.ts";
import { createAutonomy } from "./society-autonomy.ts";
import { clockSec, createCompanionSync, holdNote, resolveFollowTarget } from "./society-companions.ts";
import { observeTaskEnd, type HomeActionEvent } from "./society-tasks.ts";
import { audibleFor, groundedSituation, turnOutcome } from "./society-turn-evidence.ts";
import { verbTools, type SaidManner } from "./society-verbs.ts";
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
import type { Transit } from "./society-transit.ts";
export type SocietyEvent =
  | HomeActionEvent
  | { kind: "cognition"; agent: string; time: string; tick: number; entry: CognitionFeedEntry }
  | { kind: "act"; agent: string; body: string; text: string; reason: string; beat: number; time: string; go?: BodyGo }
  | { kind: "voice"; agent: string; text: string; beat: number; time: string }
  | { kind: "say"; agent: string; place: string; where: string; text: string; beat: number; time: string; verb?: SaidManner["verb"]; spot?: string; reason?: string }
  | { kind: "state"; phase: "running" | "idle"; note: string; agent?: string }
  | { kind: "message"; room: string; agent: string; text: string; tick: number; time: string; spot?: string }
  | { kind: "council"; agent: string; council: Council }
  | { kind: "inner"; agent: string; beat: number; step: InnerStep }
  | { kind: "worn"; agent: string; tick: number; clothes: Clothes }
  | { kind: "spot"; agent: string; place: string; room: string }
  | { kind: "sleep"; agent: string; asleep: boolean; place?: string };
export interface SocietyOptions {
  agents: AgentMindSpec[]; residents?: ScenePerson[]; seeds?: Record<string, string>; savedProject?: string; marks?: SeedMarks;
  places: (MindPlace & { bundles?: AttachedBundle[]; members?: string[]; label?: string })[];
  packages?: string[]; networks?: NetworkSpec[];
  models: Record<string, RunModel>; narrator: RunModel | null; local: LocalAsk | null; seed: string; beatMs: number;
  startDate?: string | undefined; focusPlace?: string | undefined; clothing?: DressRules | undefined;
  contagion?: ContagionConfig | undefined; councilMode?: "always" | "selective" | undefined;
  mindConfig?: MindConfigInput | undefined;
  post: (event: SocietyEvent) => void;
}
export const WORLD_RECORD = "organization/raw/noopolis/world.jsonl";
export type { AgentHistory, BodyGo, Decision, HistoryMessage };
export interface WorldObservation { time: string; minute: number; day?: number; tick?: number; simSecondsPerTick?: number; simTimeSec?: number; simRate?: number; agents: (Whereabouts & { id: string })[]; transit?: Transit; weather?: WeatherNow; civic?: CivicView; buildings?: Record<string, string> }
export async function startSociety(mind: SocietyModule, options: SocietyOptions) {
  const { agents, post } = options;
  const sources = new Map<string, Promise<ModelSource>>();
  const sourceOf = (run: RunModel): Promise<ModelSource> => {
    let source = sources.get(run.ref);
    if (!source) {
      source = modelSource(mind, run, { agents, places: options.places, targets: (id) => world.targets(id) }, options.local);
      sources.set(run.ref, source);
    }
    return source;
  };
  const keys = [...Object.values(options.models), options.narrator].flatMap((run) => (run && "key" in run && run.key ? [run.key] : []));
  const autonomyRef: { current?: ReturnType<typeof createAutonomy> } = {};
  const wakeAgent = (id: string, reason = "signal"): void => { autonomyRef.current?.wake(id, reason, Math.max(0, beat - 1)); };
  const { transport, nets, phoneRooms: roomsOf } = runRooms(mind, agents.map((agent) => agent.id), options.places, options.networks ?? [], (message) => {
    const spot = message.room.startsWith(placeRoom("")) ? world.of(message.agent).spot : undefined;
    if (!stopped && !world.sleeping(message.agent)) post({ kind: "message", ...message, tick: view.tick ?? 0, time: view.time, ...(spot && { spot }) });
  }, { onWake: (wake) => { wakeAgent(wake.recipient, "a message"); }, handles: atNames(agents), tick: () => view.tick ?? 0 });
  const networks = options.networks ?? [];
  const flight = inFlight();
  const transcript = (agent: string, place: string, text: string): void => {
    void flight.track(transport.send({ from: { type: "agent", id: agent }, target: { kind: "room", room_id: placeRoom(place) }, parts: [{ kind: "text", text }] }, { token: agent + "-token" })).catch(() => undefined);
  };
  let observed: WorldObservation | null = null;
  let positions = new Map<string, Whereabouts>();
  let transit: Transit | undefined;
  const view: WorldView = {
    get time() { return observed?.time ?? ""; }, get minute() { return observed?.minute ?? 0; }, get day() { return observed?.day; },
    get tick() { return observed?.tick ?? 0; }, get simSecondsPerTick() { return observed?.simSecondsPerTick; },
    get simTimeSec() { return observed?.simTimeSec; }, get simRate() { return observed?.simRate; },
    places: options.places, where: (id) => positions.get(id) ?? { moving: false },
    get transit() { return transit; }, get weather() { return observed?.weather; }, get civic() { return observed?.civic; },
  };
  const leaveAt = (id: string, stop: string, to?: string): void => {
    const spec = agents.find((agent) => agent.id === id);
    if (!stopped && spec) post({ kind: "act", agent: id, body: spec.body, text: "gets off at " + stop, reason: "its own decision", beat, time: view.time, go: { action: "leave", ...(to && { to }), act_id: "mind-" + id + "-leave-" + beat } });
  };
  const packages = options.packages ?? [];
  const onSpot = (agent: string, place: string, room: string): void => { if (!stopped) post({ kind: "spot", agent, place, room }); };
  const onCognition = (agent: string, entry: CognitionFeedEntry): void => {
    if (!stopped) post({ kind: "cognition", agent, time: view.time, tick: view.tick ?? 0, entry });
  };
  const cognition = createCognitionBridge({
    onCognition,
    mind, agents, homes: options.places.filter((p) => p.kind === "home").map((p) => p.id), seed: options.seed, view,
    world: () => world, mindConfig: options.mindConfig, track: flight.track,
    askS2: (spec) => { const run = options.models[spec.id]; return run ? (s, p) => lineOn(run, s, p, { purpose: "deliberation", agent: spec.id }) : null; },
  });
  const sleepBridge = createSleepBridge({
    onSpot,
    mind, agents, seed: options.seed, view, world: () => world, track: flight.track,
    askDream: (spec) => { const run = options.models[spec.id]; return run ? (s, p) => lineOn(run, s, p, { purpose: "dream", agent: spec.id }) : null; },
    dreamsEnabled: (id) => cognition.featuresOf(id).dreams, dreamFraming: cognition.dreamFraming, onDreamDelivered: cognition.onDream,
    onSleep: (agent, asleep, place) => { if (!stopped) post({ kind: "sleep", agent, asleep, ...(place && { place }) }); },
    onWake: (id, why) => { wakeAgent(id, why); }, onFailed: (error) => state(scrub(error)),
  });
  const world = createWorld({ seed: options.seed, agents, places: options.places.map((place) => worldPlace(place, packages)), view, packages, wake: (id, why) => { wakeAgent(id, why); }, clothing: options.clothing, isAsleep: sleepBridge.isAsleep, onArouse: sleepBridge.arouse });
  const autonomy = createAutonomy({ mind, world, view, transport, networks, agents, seed: options.seed, startDate: options.startDate, track: flight.track,
    onTaskEnd: observeTaskEnd(world, post, onCognition, cognition.onUse, cognition.finishPantry, cognition.inspectPantry) });
  autonomyRef.current = autonomy;
  const watch = modelCalls((kind, fields) => records.model({ minute: view.minute, time: view.time, tick: view.tick ?? 0, kind, ...fields }), () => view.tick ?? 0);
  const capture = runCapture(mind, options.seed, keys);
  const { run: moneyRun, save: saveWallets } = await restoreWallets(options.savedProject, world, capture.runId);
  const payday = payroll(world, (staff, text) => {
    const spec = agents.find((agent) => agent.id === staff);
    if (!stopped && spec) post({ kind: "act", agent: staff, body: spec.body, text, reason: "payday", beat, time: view.time });
  });
  const holdings = trackHoldings(world, !!options.clothing);
  saveWallets(holdings, 0);
  const shareWorn = (): void => { for (const change of holdings.worn()) if (!stopped) post({ kind: "worn", ...change }); };
  const decided = new Map<string, BodyAction>();
  const wakeSnap = new Map<string, { place?: string | undefined; simSec?: number | undefined }>();
  const seenInspects = new Set<string>();
  const homeOf = new Map(agents.map((agent) => [agent.id, agent.home])), autonomous = new Set(agents.filter(a => a.body === "llm").map(a => a.id));
  const castPeople = (options.residents ?? agents).map((person) => ({ ...person, home: homeOf.get(person.id) }));
  const cast = (id: string): string => sceneCast(world, castPeople, id, agent => autonomy.tasks.current(agent)?.action ?? view.where(agent).activity);
  const sessions = new Map<string, { session: PiSession; loop: AgentLoop; wake: { current: string }; base: AgentTool[] }>();
  const llmSession = async (spec: AgentMindSpec) => {
    let open = sessions.get(spec.id);
    if (open) return open;
    const run = options.models[spec.id];
    if (!run) throw Error(spec.name + " has no model. Add one in Settings > Providers.");
    const source = await sourceOf(run);
    const wake = { current: spec.id + "-wake-0" };
    const step: { context?: Parameters<StreamFn>[1]; reply: string } = { reply: "" };
    const stream = watch(source.stream(spec) ?? mind.streamSimple, { purpose: "body", agent: spec.id }, run);
    const verbs = verbTools({
      mind, world, transport, networks, phoneRoom: roomOf,
      goPlace: (id, to, companionIds) => holdNote(companions.requestGo(id, to, placeName(view, to), companionIds, clockSec(view)), placeName(view, to), world.nameOf),
      followTarget: (id) => resolveFollowTarget(id, world, companions),
      board: (id, line, name) => { decided.set(id, { kind: "board", line, text: "walks to the stop for the " + name, reason: "its own decision" }); },
      leave: leaveAt,
      acted: (id, text) => { cognition.remember(id, text); if (!stopped) post({ kind: "act", agent: id, body: spec.body, text, reason: "its own decision", beat, time: view.time }); },
      said: (id, place, text, manner, heardDetails) => {
        const passing = place.startsWith("passing:");
        cognition.rememberDialog(id, 'said "' + text + '"'); for (const h of heardDetails ?? []) if (h.band !== "gist") cognition.rememberDialog(h.agent, world.nameOf(id) + ' said "' + h.text + '"');
        if (!passing) transcript(id, place, text);
        if (heardDetails && !passing) bridge.onSaid(id, place, text, heardDetails);
        const where = passing ? place.slice("passing:".length) : placeName(view, place);
        records.trace({ agent: id, place, time: view.time, beat, said: text, asks: [{ who: spec.name, ...turnSeen(step.context), reply: step.reply }], pushes: [], winner: "", turnedDown: [] });
        if (!stopped) post({ kind: "say", agent: id, place, where, text, beat, time: view.time, ...manner, reason: "its own decision" });
      },
      wake: (id, why) => { wakeAgent(id, why); },
      phoned: (from, to, text) => { cognition.rememberDialog(from, 'texted ' + world.nameOf(to) + ': "' + text + '"'); cognition.rememberDialog(to, world.nameOf(from) + ' texted: "' + text + '"'); bridge.onPhone(from, to); cognition.onPhone(to, text); },
      handed: (from, to, item) => bridge.onHand(from, to, item),
      onSpot,
      onMoved: autonomy.tasks.interrupt, checkHomeAction: autonomy.tasks.occupied, reservePantry: cognition.reservePantry, inspectPantry: cognition.inspectPantry,
      onHomeAction: (agent, place, room, prop, action, durationSec, taskId) => {
        if (stopped || spec.body !== "llm") return;
        autonomy.startTask(agent, action, durationSec, Math.max(0, beat - 1), { place, room, prop, taskId });
        post({ kind: "home-action", agent, place, room, prop, action, durationSec, taskId });
        onCognition(agent, { kind: "task", title: prop, text: action + " (" + durationSec + "s)" });
      },
      onShopSense: cognition.onShopSense, onUse: cognition.onUse, onBlocked: cognition.onBlocked,
      onSleep: sleepBridge.goToSleep, onCaffeine: sleepBridge.noteCaffeine, onPhoneArouse: sleepBridge.phoneArouse,
      onInspect: (id, memoryLine) => {
        const key = id + "|" + memoryLine;
        if (seenInspects.has(key)) return;
        seenInspects.add(key);
        void flight.track(addMemory(mind, id, memoryLine)).catch(() => undefined);
      },
      staleSay: id => staleSpeech(wakeSnap.get(id), view, world.passingNear(id), id),
    }, spec.id);
    const contacts = agents.filter((agent) => agent.id !== spec.id).map((agent) => agent.name + " @" + (world.handles.get(agent.id) ?? agent.id)).join(", ");
    const bank = agentMemory(mind, spec.id);
    // Live endpoint sessions use automatic associative recall + salient persistence, so omit unused heavy Mneme tool schemas.
    const base = run.source === "endpoint" ? verbs : [...verbs, ...bank.tools];
    const session = new mind.Session({
      getApiKey: () => source.key || "none",
      model: source.model,
      streamFn: ((model, context, settings) => { step.context = context; return stream(model, context, settings); }) satisfies StreamFn,
      systemPrompt: bodyPrompt(spec, contacts, cognition.systemHint(spec)),
      tools: base,
      cwd: "browser:/workspaces/" + spec.id,
    });
    session.subscribe((event) => { if (event.type === "message_end" && event.message?.role === "assistant") step.reply = replyText(event.message.content); });
    const openDreamSession = async (): Promise<PiSession> =>
      new mind.Session({ getApiKey: () => source.key || "none", model: source.model, streamFn: stream, tools: bank.tools, cwd: "browser:/workspaces/" + spec.id });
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
    spec.body === "llm" ? null : spec.parts?.length ? options.models[spec.id] ?? options.narrator : spec.voice ? options.narrator : null;
  const records = lineRecords();
  let beat = 0;
  let stopped = false;
  const last = new Map<string, string>();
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
    const place = view.where(spec.id).place ?? view.where(spec.id).to;
    const from = placeName(view, place);
    const act_id = "mind-" + spec.id + "-" + tag + at;
    const go: BodyGo | undefined = action.kind === "go" ? { to: action.to, ...(view.where(spec.id).moving && { replan: true }), ...(action.with?.length && { with: action.with }), act_id } : action.kind === "board" ? { action: "board", line: action.line, act_id } : undefined;
    post({ kind: "act", agent: spec.id, body: spec.body, text: action.text, reason: action.reason, beat: at, time: view.time, ...(go && { go }) });
    if (spec.voice && !world.sleeping(spec.id)) void flight.track(narrate(spec, action, at, from, place)).catch((error: unknown) => state(scrub(error)));
  };
  // Two who walk together leave at once. Inside its own turn the decision is kept too, and `last` stops it going out twice.
  const companions = createCompanionSync({ world, view, wake: (id, why) => { world.notify(id, why + "."); }, dispatchGo: (id, to, atOnce, withIds) => {
    const spec = agents.find((agent) => agent.id === id), action: BodyAction = { kind: "go", to, ...(withIds?.length && { with: [...withIds] }), text: "walks to " + placeName(view, to), reason: "its own decision" };
    world.walkWith(id, to, withIds); cognition.remember(id, action.text + (withIds?.length ? " with " + withIds.map(world.nameOf).join(", ") : ""));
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
      const news = await unreadNews(transport, world, agents, spec.id, reach);
      const healthText = bridge.health(spec.id);
      companions.onTurnStart(spec.id);
      const parts = wakeParts(world.wakeInput(spec.id, { reach: reach.map((n) => networkName(n) + (n.how === "item" ? " (" + (n.item ?? "phone") + ")" : "")), ...news }));
      me.notes = [];
      const unreadSpeech = audibleFor(world, spec.id, view.minute).selected.map((e) => (e.speaker ?? e.who) + ": " + e.text);
      const presentNames = parts.people.map((p) => p.split(" @")[0] ?? p);
      const { componentLines, coalaMemories } = await cognition.prepareWake(spec, {
        sleepText: sleepBridge.describe(spec.id), healthText, situation: groundedSituation(parts, world, spec, view), presentNames, heardLines: unreadSpeech,
        holding: parts.holding, shopNotes: parts.things.filter((t) => /reserved|behind till/i.test(t)),
      });
      const presented = await autonomy.enrichWake(spec, parts, cast(spec.id), healthText, componentLines, coalaMemories);
      const ask = autonomy.formatDeltaWake(spec, parts, healthText, options.models[spec.id]?.source === "endpoint");
      world.log("wake", { agent: spec.id, beat: at, text: ask, heardLines: presented.map(e => e.line) });
      decided.delete(spec.id);
      wakeSnap.set(spec.id, { place: here.place, simSec: view.simTimeSec });
      const beforeRecord = world.record.length;
      const reply = (await open.loop.wake({ id: open.wake.current, kind: "schedule", text: ask })).text.trim();
      const recent = world.record.slice(beforeRecord).filter((entry) => entry.agent === spec.id);
      autonomy.noteOutcome(spec.id, at, recent.some((entry) => entry.kind === "say"), recent.some((entry) => ["go", "leave", "board", "used", "hand", "take", "phone", "post"].includes(entry.kind)), me.waitingFor);
      const choice = decided.get(spec.id) ?? { kind: "wait", text: reply || "stays put", reason: "its own decision" };
      world.log("decided", { agent: spec.id, beat: at, text: choice.text, outcome: turnOutcome(recent, reply) });
      if (!stopped && !world.sleeping(spec.id)) acted(spec, choice, at);
    } finally {
      wakeSnap.delete(spec.id);
      const went = decided.get(spec.id); companions.onTurnDone(spec.id, went?.kind === "go" ? went.to : undefined);
      holdings.note(); saveWallets(holdings, view.tick ?? 0); shareWorn(); state("thought", spec.id);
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
  const busy = new Set<string>();
  let paused = false;
  const tick = (): void => {
    if (stopped || paused || !observed) return;
    const at = beat;
    beat += 1; companions.flush(clockSec(view));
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
      void flight.track(think(spec, at)).catch((error: unknown) => state(scrub(error))).finally(() => busy.delete(spec.id));
    }
    bridge.step(at);
    holdings.note(); saveWallets(holdings, view.tick ?? 0); shareWorn();
  };
  const marks = options.marks ?? browserMarks();
  for (const [agentId, seed] of Object.entries(options.seeds ?? {})) {
    try { await plantSeed(mind, agentId, seed, marks); } catch (error) { state(scrub(error)); }
  }
  const timer = options.beatMs > 0 ? setInterval(tick, options.beatMs) : null;
  state("started");
  return {
    observe(next: WorldObservation): void {
      const first = !observed, was = observed?.civic;
      const before = new Map(agents.map((agent) => [agent.id, world.of(agent.id).place]));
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
      if (first) world.settle(new Map());
      sleepBridge.step();
      if (!first) world.settle(before);
      autonomy.advanceTasks(beat);
      cognition.step();
      companions.flush(clockSec(view));
      const beforePay = world.record.length;
      if (!stopped) payday(next.minute, tickNow);
      if (world.record.length !== beforePay) { holdings.note(); saveWallets(holdings, view.tick ?? 0); }
      for (const spec of agents) {
        const now = world.placeOf(spec.id);
        if (first || !now || now.id === before.get(spec.id) || stopped) continue;
        if (world.of(spec.id).spot) onSpot(spec.id, now.id, world.roomOf(spec.id) ?? world.of(spec.id).spot ?? "");
        cognition.onArrive(spec.id, now.id, now.name);
        const text = now.setup.space === "vehicle" ? "rides the " + now.name : "arrives at " + now.name;
        post({ kind: "act", agent: spec.id, body: spec.body, text, reason: "the walk ended", beat, time: view.time });
      }
      if (first) tick();
    },
    pause(on: boolean): void { paused = on; },
    /** Runs one beat now, as the timer would: nothing while stopped, paused or before the first observation. */
    step(): void { tick(); },
    idle: (): Promise<void> => flight.idle(),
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
    stop(): void { stopped = true; if (timer !== null) clearInterval(timer); state("stopped"); },
    councils: (agentId: string): Council[] => records.councils(agentId),
    line: records.line,
    files: async () => [...await capture.files([...sessions.keys()], openBanks().filter((id) => agents.some((agent) => agent.id === id && agent.body === "mechanical"))), { path: WORLD_RECORD, text: world.record.map((entry) => JSON.stringify(entry)).join("\n") + "\n" }],
    privateCaptureFiles: () => capture.privateFiles(records.calls, agents.flatMap((agent) => records.councils(agent.id))),
    history: (agentId: string): Promise<AgentHistory> => agentHistory(agentId, [...roomsOf(agentId), ...nets.filter((net) => net.members.includes(agentId))], transport, world.record),
    records: async (cursor: RecordsCursor) => ({ run: capture.runId, ...await readRecords({ record: world.record, calls: records.calls, agents: openBanks(),
      ledger: (id, name) => (name === "causal" ? capture.read(id, "telemetry/causal.jsonl") : memoryLedgerText(mind, id)) }, cursor) }),
    payments: (from: number) => ({ run: moneyRun, banking: packages.includes("banking"), ...paymentsSince(world.record, from) }),
    money: () => liveMoney(world, agents.map((agent) => agent.id), view.tick ?? 0, moneyRun),
    record: (at: number, list: "world" | "calls" = "world") => ({ run: capture.runId, entry: recordAt(list === "calls" ? records.calls : world.record, at) }),
  };
}
