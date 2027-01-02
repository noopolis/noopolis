// Each agent's mind as its profile sets it, and the one mind worker per society that runs them.
// The body, rules and voice are saved in the project (person.mind); memories live in Mneme inside the worker; messages in its Moltnet.
// The live dock reports each frame here; the minds see the clock and places, and their moves go back to the city.
import {
  dailyMemory, placeWindows, householdMeals, clockTime, jobOf, type Meal, CASH, CREDIT_CARD, DEBIT_CARD, agentBody, innerParts, clothesOf, defaultBundles, isStationary, livesAt, postOf, worksAt, tripsOf, defaultDressRules, installedPackages, mindPlaceTeams, openingBank, ownChoice, placeMembers, readAgentModel, readBanking, readClothing, socialContacts, societyNetworks, supportedItems, teamSetup, voiceSheets,
  type AgentBody, type AgentRules, type AttachedBundle, type CivicMoment, type CivicView, type DressRules, type LiveEdit, type Person, type Society, type Trip, type WeatherNow,
} from "@noopolis/model";
import { calendarPlace, noteMindTyping } from "../../worlds/contract/index.ts";
import type { TravelReceipt } from "../../simulation/live/index.ts";
import { OWN_CHOICE_STEP_SECONDS, ownChoiceMinds, withOwnChoice } from "./personal-run.ts";
import { indoorClock, openIndoors } from "./indoor-tape.ts";
import { closeGate, closeGateAgain, gated, notePace, openGate } from "./thought-gate.ts";
import { notePast, noteQuiet } from "./mind-notes.ts";
import { noteMindLine, type LineEvent } from "./agent-lines.ts";
import { noteInnerCouncil, noteInnerStep, type InnerStepEvent } from "./inner-talk.ts";
import { clearCognition } from "./mind-cognition.ts";
import { noteMessage } from "./org-chat.ts";
import { clearWorn } from "./live-worn.ts";
import { LateWorker } from "./late-worker.ts";
import { localModelsPort } from "./local-models.ts";
import { openOwnChoice } from "./morning-before.ts";
import { noteInWorld, saleNote } from "./world-notes.ts";
import { agentRunModel, modelRef, readProviders, runModel, type ProvidersState, type RunModel } from "./model-providers.ts";

export interface AgentMind { body: AgentBody; rules: AgentRules; voice: boolean }

/** An agent's mind with its defaults filled in: a mechanical body on fixed rules, silent. */
export const agentMind = (society: Society, person: Person): AgentMind =>
  ({ body: agentBody(society, person), rules: person.mind?.rules ?? "deterministic", voice: person.mind?.voice ?? false });

/** A person's private inner council before one line: who pushed for what, whom it followed, what it said. */
export interface MindCouncil { agent: string; place: string; time: string; beat: number; heard: string[]; pushes: { part: string; text: string }[]; winner: string; said: string; note?: string }

/** Everything behind one line said aloud: each reply asked of the model with its prompt (the person's own last), the
 * parts' pushes and whom the person followed (none for a plain voice), and the tries turned down before it. */
export interface MindLineTrace {
  agent: string; place: string; time: string; beat: number; said: string;
  asks: { who: string; system: string; prompt: string; reply: string }[];
  pushes: { part: string; text: string }[]; winner: string; note?: string; turnedDown: { text: string; why: string }[];
}

export interface MindEvent extends LineEvent {
  kind: "act" | "voice" | "say" | "heard" | "state" | "council" | "inner";
  council?: MindCouncil; step?: InnerStepEvent;
  go?: { act_id: string; to?: string; action?: "go" | "board" | "leave"; line?: string; stop?: string };
  reason?: string; spot?: string; verb?: string; phase?: "running" | "idle"; note?: string; morning?: string;
}

export interface MindHistory {
  // dir: said or heard; to: who it was said to; time: when, on the clock; why: what the speaker saw when it chose to.
  messages: { from: string; text: string; room: string; dir?: "said" | "heard"; to?: string[]; time?: string; why?: string; perception?: "partial" | "gist" }[];
  contacts: string[];
  // Its AI turns, newest first: what it saw, what it chose and what it said on the way.
  decisions?: { beat: number; time: string; saw: string; chose: string; said: string[] }[];
}

// secret: held as sensitive or secret in its Mneme ledger.
export interface MindMemory { id: string; text: string; secret?: boolean }

export interface Whereabouts {
  id: string; place?: string; from?: string; to?: string; moving: boolean; progress?: number; activity?: string; y?: number;
  riding?: { line: string; vehicle?: string; board?: string; stop?: string; stage?: string };
  nearby?: { id: string; where: string; relation?: "together" | "ahead" | "behind" | "passing"; distanceM?: number }[];
}
/** The city's lines as a mind run sees them: those that board at each place, and every stop's name. */
interface Transit { lines: Record<string, { line: string; name: string; to: Record<string, { stop: string; ticks: number }> }[]>; stops: Record<string, Record<string, string>> }
interface LiveFrameNote {
  travel?: TravelReceipt[];
  projectId: string; tick: number; tickMinutes?: number; time: string; simTimeSec?: number; simRate?: number; agents: Whereabouts[]; transit?: Transit | undefined; weather?: WeatherNow | undefined;
  civic?: CivicView | undefined; moment?: CivicMoment | undefined; buildings?: Record<string, string> | undefined;
}

const frames = new Map<string, LiveFrameNote>();
const running = new Map<string, string[]>();
const frameListeners = new Set<(note: LiveFrameNote) => void>();
const minuteOf = (time: string): number => { const [h = 0, m = 0] = time.split(":").map(Number); return h * 60 + m; };
let listening = false;
function listen(): void { if (listening) return; listening = true; window.addEventListener("noopolis-live-frame", onFrame); }
const onFrame = (event: Event): void => {
  if (!(event instanceof CustomEvent)) return;
  const note = event.detail as LiveFrameNote;
  // The world began again under people who remember its later steps: they begin again with it.
  if (gated(note.projectId) && note.tick < (frames.get(note.projectId)?.tick ?? 0)) resetProfileRun(note.projectId);
  frames.set(note.projectId, note);
  indoorClock(note.projectId, { tick: note.tick, sec: note.simTimeSec, tickSec: note.tickMinutes && note.tickMinutes * 60 });
  for (const listener of frameListeners) listener(note);
  if (running.has(note.projectId)) workers.get(note.projectId)?.postMessage({ type: "society-world", observation: observationOf(note) });
};
const observationOf = (note: LiveFrameNote) => ({
  time: note.time, minute: minuteOf(note.time), ...(note.simTimeSec !== undefined && { simTimeSec: note.simTimeSec }),
  ...(note.simRate !== undefined && { simRate: note.simRate }), ...(note.moment && { day: note.moment.day }),
  tick: note.tick, agents: note.agents, ...(note.travel && { travel: note.travel }), ...(note.buildings && { buildings: note.buildings }), ...(note.transit && { transit: note.transit }), ...(note.weather && { weather: note.weather }), ...(note.civic && { civic: note.civic }),
});

export function liveMoment(projectId: string): CivicMoment | undefined { listen(); return frames.get(projectId)?.moment; }
export function liveWhereabouts(projectId: string, agentId: string): { tick: number; time: string; where: Whereabouts | undefined } | undefined {
  listen();
  const note = frames.get(projectId);
  return note && { tick: note.tick, time: note.time, where: note.agents.find((agent) => agent.id === agentId) };
}
export function onLiveFrame(listener: (projectId: string) => void): () => void {
  listen();
  const wrapped = (note: LiveFrameNote): void => listener(note.projectId);
  frameListeners.add(wrapped);
  return () => frameListeners.delete(wrapped);
}

/** A mind steers its agent through the live world, except the mechanical body on fixed rules: the world's own routine. */
export const steers = (mind: AgentMind): boolean => mind.body !== "mechanical" || mind.rules === "stochastic";

/** The society with the agents its minds steer named in the live session, so the world lets their acts move them. */
export function withSteeredAgents(project: Society): Society {
  // A stationary body never walks, so no mind steers it: the world keeps it at its post.
  const alone = ownChoice(project);
  const agents = project.people.filter((person) => person.mind && !isStationary(person) && (alone || steers(agentMind(project, person)))).map((person) => person.id).sort();
  return agents.length ? { ...project, liveSession: { ...project.liveSession, agents, ...(alone && { simSecondsPerTick: OWN_CHOICE_STEP_SECONDS }) } } : project;
}

/** A message one of the run's Moltnet rooms took, as the mind worker reports it. */
interface RoomMessage { room: string; agent: string; text: string; tick: number; time?: string; spot?: string }
const isMessage = (data: object): data is RoomMessage => {
  const m = data as Partial<Record<keyof RoomMessage, unknown>>;
  return typeof m.room === "string" && typeof m.agent === "string" && typeof m.text === "string" && typeof m.tick === "number";
};

const workers = new Map<string, LateWorker>(), lone = new WeakSet<LateWorker>();
const listeners = new Set<(projectId: string, event: MindEvent) => void>(), waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
let asked = 0;
type MindMessage = { kind?: string; id?: number; ok?: boolean; value?: unknown; error?: string } & Parameters<typeof notePace>[1] & Parameters<typeof notePast>[1];
/** The mind worker for a society, created on first use. `alone`: for people who decide for themselves, in place of the one before. */
export function mindWorker(projectId: string, alone?: boolean): LateWorker {
  let worker = workers.get(projectId);
  if (worker && lone.has(worker) !== (alone ?? lone.has(worker))) worker = void worker.terminate();
  if (!worker) {
    // Own-choice worlds need their minds to finish the first step.
    worker = new LateWorker(alone ? openOwnChoice : () => new Worker(new URL("../../../scripts/mind-session-worker.ts", import.meta.url), { type: "module" }), !alone);
    if (alone) lone.add(worker);
    worker.addEventListener("message", (message) => {
      const { data } = message as MessageEvent<MindMessage>;
      if (data.kind === "reply" && typeof data.id === "number") {
        const pending = waiting.get(data.id);
        waiting.delete(data.id);
        if (data.ok) pending?.resolve(data.value);
        else pending?.reject(Error(data.error ?? "The mind worker failed."));
        return;
      }
      if (data.kind === "pace") { notePace(projectId, data); return; }
      if (data.kind === "past") { notePast(projectId, data); return; }
      if (noteQuiet(projectId, data)) return;
      if (data.kind === "typing") {
        const ev = data as { agent?: unknown; active?: unknown };
        if (typeof ev.agent === "string" && typeof ev.active === "boolean") noteMindTyping(ev.agent, ev.active);
        return;
      }
      if (data.kind === "message") { if (isMessage(data)) noteMessage(projectId, { room: data.room, agent: data.agent, text: data.text, tick: data.tick, time: data.time, spot: data.spot }); return; }
      if (data.kind !== "heard" && data.kind !== "act" && data.kind !== "voice" && data.kind !== "say" && data.kind !== "state" && data.kind !== "council" && data.kind !== "inner") return;
      const event = data as MindEvent, tick = event.tick ?? frames.get(projectId)?.tick;
      if (event.kind === "inner" && event.agent && event.step && event.beat !== undefined) noteInnerStep(projectId, event.agent, event.beat, event.step, tick);
      if (event.kind === "council" && event.council) noteInnerCouncil(projectId, event.council, tick);
      if (event.kind === "act" && event.go && event.agent) window.dispatchEvent(new CustomEvent("noopolis-mind-go", { detail: { actor: event.agent, ...event.go } }));
      if ((event.kind === "voice" || event.kind === "say") && event.agent && event.text) {
        window.dispatchEvent(new CustomEvent("noopolis-mind-voice", { detail: { agent: event.agent, text: event.text } }));
      }
      noteMindLine(projectId, event, tick, frames.get(projectId)?.time);
      const sale = event.kind === "act" && event.agent && event.text ? saleNote(event.text) : undefined;
      if (sale && event.agent) noteInWorld(event.agent, sale);
      for (const listener of listeners) listener(projectId, event);
    });
    workers.set(projectId, worker);
  }
  return worker;
}

export function onMindEvent(listener: (projectId: string, event: MindEvent) => void): () => void { listeners.add(listener); return () => listeners.delete(listener); }
type Ask =
  | { op: "export" } | { op: "record"; at: number; list: "world" | "calls" }
  | { op: "records"; cursor: { world: number; calls: number; memory: Record<string, number>; causal: Record<string, number> } }
  | { op: "history" | "memories" | "councils"; agent: string }
  | { op: "line"; agent: string; beat: number; text?: string }
  | { op: "edit-memory"; agent: string; memoryId: string; text: string }
  | { op: "add-memory"; agent: string; text: string }
  | { op: "holding"; agent: string; tick?: number }
  | { op: "till"; place: string } | { op: "payments"; from: number } | { op: "money" }
  | { op: "edit"; agent: string; edit: LiveEdit };

export function askMind(projectId: string, request: Ask): Promise<unknown> {
  asked += 1;
  const id = asked;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    mindWorker(projectId).postMessage({ type: "ask", id, ...request });
  });
}

/** Whether a society has a mind worker, so its run's records can be read without starting one. */
export const hasMindWorker = (projectId: string): boolean => workers.has(projectId);
/** Whether a society's minds run, awake or paused. */
export const mindRunning = (projectId: string): boolean => running.has(projectId);

export interface RunFile { path: string; text: string }
/** The society run's Daimon and Mneme files, at the paths a local run exports them; none when no mind ran. */
export async function mindRunFiles(projectId: string): Promise<RunFile[]> {
  if (!workers.has(projectId)) return [];
  const files = await askMind(projectId, { op: "export" });
  return Array.isArray(files) ? files.filter((file): file is RunFile => !!file && typeof file === "object" && typeof file.path === "string" && typeof file.text === "string") : [];
}

const SHOP = /market|bakery|pharmacy|grocery|shop|store|cafe/i;

function buildingOf(project: Society, team: Society["teams"][number]): string | undefined {
  if (team.mapBuilding !== undefined) return "bldg:" + String(team.mapBuilding);
  if (team.groupType !== "Household" || !team.mapAt) return undefined;
  const p = team.mapAt;
  const peers = project.teams.filter((other) => other.groupType === "Household" && other.mapAt && Math.hypot(p[0] - other.mapAt[0], (p[1] - other.mapAt[1]) * Math.cos((p[0] + other.mapAt[0]) * Math.PI / 360)) * 111_320 <= 16).map((o) => o.id).sort();
  return peers.length > 1 ? peers[0] : undefined;
}

/** The places a mind may go: homes, shops, parks and workplaces, as the live world names them, each with its bundles.
 * While the Clothing package is installed every home carries a wardrobe. */
export function mindPlaces(project: Society) {
  const dressed = !!readClothing(project);
  const withWardrobe = (bundles: AttachedBundle[]): AttachedBundle[] => (bundles.some((entry) => entry.bundle === "wardrobe") ? bundles
    : [...(bundles.length ? bundles : defaultBundles(false)), { bundle: "wardrobe" }]);
  const teams = mindPlaceTeams(project).map((team) => {
    const home = team.groupType === "Household", building = buildingOf(project, team);
    return {
      id: team.id, name: team.name, kind: home ? "home" as const : SHOP.test(team.name) ? "shop" as const : "work" as const,
      ...(building && { building }),
      label: team.buildingUse ?? (home ? "home" : team.groupType?.toLowerCase() ?? "place"),
      bundles: home && dressed ? withWardrobe(team.bundles ?? []) : team.bundles ?? [], members: placeMembers(project, team),
      hours: placeWindows(project, team.id),
    };
  });
  return [...teams, ...(project.outdoorPlaces ?? []).map((place) => ({ id: place.id, name: place.name, kind: "park" as const, label: place.kind,
    hours: placeWindows(project, place.id) }))];
}

/** The model an agent with a model body thinks on: its own, picked in its profile from Settings > Providers, or none. */
export function ownRunModel(person: Person, state: ProvidersState = readProviders()): RunModel | null {
  const own = readAgentModel(person);
  return own ? runModel(modelRef(own.provider, own.name), state) : null;
}

/** Whether an agent's mind is a model body with no model set up for it here, so it cannot think. Who decides alone asks none. */
export const needsModel = (project: Society, person: Person, state?: ProvidersState): boolean =>
  !ownChoice(project) && !!person.mind && agentBody(project, person) === "llm" && !ownRunModel(person, state);

/** The one model a person's inner parts think on: an LLM body's own, else the one picked for its parts, else the
 * first chat model set up in Settings > Providers; null when there is none. */
export function innerRunModel(project: Society, person: Person, state: ProvidersState = readProviders()): RunModel | null {
  if (!innerParts(person).length) return null;
  const own = agentBody(project, person) === "llm" ? ownRunModel(person, state) : null;
  return own ?? agentRunModel(person.mind?.model, "", state);
}

/** The configured model each LLM agent runs on, its own only, and each inner mind's; the names of LLM agents without
 * one, and of inner minds with no model at all, whose parts stay quiet. */
export function agentModels(project: Society): { models: Record<string, RunModel>; missing: string[]; quiet: string[] } {
  const state = readProviders();
  const models: Record<string, RunModel> = {}, missing: string[] = [], quiet: string[] = [];
  for (const person of project.people) {
    if (!person.mind) continue;
    const llm = agentBody(project, person) === "llm";
    const run = llm ? ownRunModel(person, state) : null;
    if (run) models[person.id] = run;
    else if (llm) missing.push(person.name);
    if (!innerParts(person).length) continue;
    const inner = innerRunModel(project, person, state);
    if (inner) models[person.id] ??= inner;
    else quiet.push(person.name);
  }
  return { models, missing, quiet };
}

/** The day its home and workplace give an agent, in plain words for an LLM body's brief. */
function dayBrief(project: Society, person: Person, day: readonly Trip[]): string {
  const home = livesAt(project, person), work = worksAt(project, person);
  if (!home) return "";
  // A room ("org/common") goes by its place's name.
  const name = (id: string): string => project.teams.find((team) => team.id === id || team.id === id.split("/")[0])?.name ?? id;
  const legs = day.map((trip) => trip.departure + " to " + name(trip.to)).join(", ");
  return "You live at " + home.name + "." + (work ? " You work at " + work.name + "." : "") + (legs ? " Your usual day: " + legs + "." : "");
}

/** Where an agent works, the organization that place belongs to and what both do, in plain words. */
function workBrief(project: Society, person: Person): string {
  const work = worksAt(project, person);
  if (!work) return "";
  const parent = project.teams.find((team) => team.id === work.parentId && team.groupType !== "Circle");
  return "You work at " + work.name + (parent ? ", part of " + parent.name + ". " + parent.description : ".") + " " + work.description;
}

/** A household's meals in plain words for an LLM body's brief. */
const mealBrief = (meals: readonly Meal[]): string => meals.length ? "Your household eats " + meals.map((meal) => meal.kind + " at " + clockTime(meal.start))
  .join(" and ") + " together at home in the kitchen; be home for them." : "";

/** Who takes part in the world run: every agent whose mind was set in its profile and, while Banking is installed,
 * every agent the world moves money for even on its default rules: one holding a card, cash or its own bank values, and the
 * staff a place with payroll pays. Without this a café regular with a debit card never buys and no wage is paid. */
export function runsInWorld(project: Society): (person: Person) => boolean {
  if (!readBanking(project)) return (person) => !!person.mind;
  const packages = installedPackages(project);
  const paid = new Set(mindPlaceTeams(project).flatMap((team) => {
    const setup = teamSetup(project, team);
    return setup.wages ? setup.staff : [];
  }));
  const carded = (person: Person): boolean => supportedItems(person.items ?? [], packages).some((item) => item.label === DEBIT_CARD || item.label === CREDIT_CARD || item.label === CASH);
  return (person) => !!person.mind || !!person.bank || paid.has(person.id) || carded(person);
}

/** Each agent in the world run (`runsInWorld`), as the mind worker runs it: its voice (SOUL.md) shapes all it says. */
export function profileRunAgents(project: Society) {
  const clothing = !!readClothing(project);
  const banking = readBanking(project);
  const meals = householdMeals(project);
  return project.people.filter(runsInWorld(project)).map((person) => {
    const own = person.trips ?? [], fixed = isStationary(person);
    const home = (fixed ? postOf(project, person)?.id : own[0]?.from ?? livesAt(project, person)?.id) ?? "";
    const trips = tripsOf(project, person);
    const day = trips.map((trip) => ({ at: minuteOf(trip.departure), to: trip.to, by: trip.mode }));
    const atHome = meals.get(livesAt(project, person)?.id ?? ""), table = atHome ? [atHome.breakfast, atHome.dinner] : [];
    return {
      id: person.id, name: person.name, role: jobOf(project, person),
      ...(person.age !== undefined && { age: person.age }),
      brief: [person.goal, person.instructions, dayBrief(project, person, trips), mealBrief(table)].map((text) => text.trim()).filter(Boolean).join("\n\n"),
      duties: [workBrief(project, person), person.goal, person.instructions].map((text) => text.trim()).filter(Boolean).join(" "),
      ...agentMind(project, person),
      home, ...(day.length && { day }), ...(table.length && { meals: table }),
      ...(person.soul?.trim() ? { soul: person.soul.trim() } : {}),
      // A package's items run only while it is installed; they stay on the agent either way.
      items: supportedItems(person.items ?? [], installedPackages(project)),
      ...(banking && { bank: openingBank(person, banking) }),
      ...(person.senses && { senses: person.senses }),
      ...(fixed && { stationary: true }),
      ...(clothing && { clothes: clothesOf(project, person) }),
      ...socialContacts(project, person),
      ...(innerParts(person).length && { parts: innerParts(person).map((part) => ({ name: part.name, voice: part.voice })), ...(person.story.trim() && { story: person.story.trim() }) }),
    };
  });
}

/** The dress rule a run follows, present only while the Clothing package is installed. */
export function clothingRules(project: Society): DressRules | undefined {
  const settings = readClothing(project);
  return settings && { coatBelowC: settings.coatBelowC ?? defaultDressRules.coatBelowC, umbrellaFrom: settings.umbrellaFrom ?? defaultDressRules.umbrellaFrom };
}
/** Every agent's starting memory (MEMORY.md) by agent id, planted in its Mneme bank when a run starts. */
export const startingMemoryOf = (project: Society): Record<string, string> =>
  Object.fromEntries(project.people.flatMap((person) => {
    const source = person["promotedFrom"];
    if (project.population !== "population/amsterdam-centre" || typeof source !== "string" || !person.mind
      || agentBody(project, person) !== "llm") return person.seed?.trim() ? [[person.id, person.seed]] : [];
    const moment = frames.get(project.id)?.moment;
    const memory = dailyMemory(project.populationSettings?.seed ?? "amsterdam-centre", source, moment ? moment.day * 1440 + moment.minute : 0);
    return [[person.id, [person.seed, `Yesterday: ${memory.yesterday}. I remember a ${memory.memory}.`].filter(Boolean).join("\n")]];
  }));

/** Forgets what a run left behind; `running` holds the agents a model body steers, so the world keeps its routine off them. */
const clearRun = (projectId: string): void => { openIndoors(projectId, running.get(projectId) ?? []); clearCognition(projectId); };

export function prioritizeProfileRun(projectId: string, alone: boolean): void {
  mindWorker(projectId, alone).prioritize();
}

/** Wakes every agent whose mind was set in its profile, except a model body with no model. The city clock never waits for
 * a model. `resumeAt`: the step a saved run goes on from. Returns how many woke and who has no model. */
export function startProfileRun(design: Society, paused = false, resumeAt?: number): { started: number; missing: string[]; quiet: string[] } {
  const alone = ownChoice(design), project = alone ? withOwnChoice(design) : design;
  clearWorn(project.id);
  const { models, missing, quiet } = alone ? { models: {}, missing: [], quiet: [] } : agentModels(project);
  const asleep = new Set(alone ? [] : project.people.filter((person) => needsModel(project, person)).map((person) => person.id));
  const agents = profileRunAgents(project).filter((agent) => !asleep.has(agent.id));
  const narrator = alone ? null : agentRunModel(undefined, "");
  const local = [...Object.values(models), narrator].some((run) => run?.source === "browser");
  listen();
  const controlled = agents.filter((agent) => agent.body === "llm").map((agent) => agent.id);
  running.set(project.id, controlled); clearRun(project.id);
  const gate = alone && agents.length ? closeGate(project.id) : undefined;
  if (gate === undefined) openGate(project.id);
  const residents = project.people.map((person) => ({ id: person.id, name: person.name, role: jobOf(project, person) }));
  const message = { type: "society", paused, agents, residents, seeds: startingMemoryOf(project), places: mindPlaces(project), packages: installedPackages(project), networks: societyNetworks(project), models, narrator, seed: project.id, beatMs: alone ? 0 : 500,
    ...(project.liveSession?.date && { startDate: project.liveSession.date, calendarPlace: calendarPlace(project) }), ...(project.worldFocus?.place && { focusPlace: project.worldFocus.place }),
    ...(clothingRules(project) && { clothing: clothingRules(project) }),
    ...(controlled.length && { mindConfig: alone ? ownChoiceMinds : { preset: "deep", psyche: "jungian" } }), ...(alone && { councilMode: "selective", gate, morning: { project }, personalVoices: voiceSheets(project), ...(resumeAt !== undefined && { resumeAt }) }),
    ...(alone && project.contagion && { contagion: project.contagion }) };
  mindWorker(project.id, alone).postMessage(message, local ? [localModelsPort()] : []);
  const note = frames.get(project.id);
  if (note) workers.get(project.id)?.postMessage({ type: "society-world", observation: observationOf(note) });
  else if (alone) window.dispatchEvent(new Event("noopolis-live-frame-request")); // the first step was shown before anybody listened
  return { started: agents.length, missing, quiet };
}

/** A confirmed session reset: the run's minds and money start again as a fresh run of the same design would. */
export const resetProfileRun = (projectId: string): void => {
  clearRun(projectId);
  window.dispatchEvent(new CustomEvent("noopolis-mind-voice-reset"));
  const gate = closeGateAgain(projectId);
  if (running.has(projectId)) { frames.delete(projectId); workers.get(projectId)?.postMessage({ type: "society-reset", gate }); }
};
export function pauseProfileRun(projectId: string, paused: boolean): void { if (running.has(projectId)) workers.get(projectId)?.postMessage({ type: "society-pause", paused }); }
export function stopProfileRun(projectId: string): void {
  running.delete(projectId);
  clearRun(projectId); openGate(projectId);
  workers.get(projectId)?.postMessage({ type: "society-stop" });
}
