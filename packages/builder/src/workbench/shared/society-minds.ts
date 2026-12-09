// Each agent's mind as its profile sets it, and the one mind worker per society that runs them.
// The profile choice is a browser setting; memories live in Mneme inside the worker; messages in its Moltnet.
// The live dock reports each frame here; the minds see the clock and places, and their moves go back to the city.
import { readAgentModel, type Society } from "@noopolis/model";
import { localModelsPort } from "./local-models.ts";
import { agentRunModel, modelRef, readProviders, type RunModel } from "./model-providers.ts";
export type MindBody = "mechanical" | "llm";
export type MindRules = "deterministic" | "stochastic";

export interface AgentMind {
  body: MindBody;
  rules: MindRules;
  voice: boolean;
}

export const defaultMind: AgentMind = { body: "mechanical", rules: "deterministic", voice: false };

export interface MindEvent {
  kind: "act" | "voice" | "say" | "state";
  go?: { to: string; act_id: string };
  time?: string;
  agent?: string;
  text?: string;
  reason?: string;
  /** Where a "say" line was said, by name. */
  where?: string;
  body?: string;
  beat?: number;
  phase?: "running" | "idle";
  holding?: boolean;
  note?: string;
}

export interface MindHistory {
  messages: { from: string; text: string; room: string }[];
  contacts: string[];
}

export interface MindMemory { id: string; text: string }

export interface Whereabouts { id: string; place?: string; from?: string; to?: string; moving: boolean; progress?: number }
interface LiveFrameNote { projectId: string; tick: number; time: string; agents: Whereabouts[] }

const frames = new Map<string, LiveFrameNote>();
const running = new Set<string>();
const frameListeners = new Set<(note: LiveFrameNote) => void>();
const minuteOf = (time: string): number => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

let listening = false;
// Installed on first use, so loading this module changes nothing until a mind feature asks.
function listen(): void {
  if (listening) return;
  listening = true;
  window.addEventListener("noopolis-live-frame", onFrame);
}
const onFrame = (event: Event): void => {
  if (!(event instanceof CustomEvent)) return;
  const note = event.detail as LiveFrameNote;
  frames.set(note.projectId, note);
  for (const listener of frameListeners) listener(note);
  if (running.has(note.projectId)) {
    workers.get(note.projectId)?.postMessage({ type: "society-world", observation: { time: note.time, minute: minuteOf(note.time), agents: note.agents } });
  }
};

/** Where an agent was on the last live frame, and at which tick. */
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

/** A stored mind as the app reads it. The retired "custom" body (a fixed habit model) loads as seeded mechanical rules. */
function storedMind(mind: AgentMind): AgentMind {
  return (mind.body as string) === "custom" ? { ...mind, body: "mechanical", rules: "stochastic" } : mind;
}

const storeKey = (projectId: string): string => "noopolis-minds/" + projectId;

/** The agents whose mind was set in their profile. */
export function agentMinds(projectId: string): Record<string, AgentMind> {
  try {
    const raw = localStorage.getItem(storeKey(projectId));
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(Object.entries(parsed as Record<string, AgentMind>).map(([id, mind]) => [id, storedMind(mind)]));
  } catch {
    return {};
  }
}

export function saveAgentMind(projectId: string, agentId: string, mind: AgentMind): void {
  const all = { ...agentMinds(projectId), [agentId]: mind };
  try {
    localStorage.setItem(storeKey(projectId), JSON.stringify(all));
  } catch {
    // Private windows may refuse storage; the choice then lasts for this page only.
  }
  window.dispatchEvent(new CustomEvent("noopolis-mind-profile", { detail: { projectId, agentId } }));
}

/** A mind steers its agent through the live world, except the mechanical body on fixed rules: the world's own routine. */
export const steers = (mind: AgentMind): boolean => mind.body !== "mechanical" || mind.rules === "stochastic";

/** The society with the agents its minds steer named in the live session, so the world lets their acts move them. */
export function withSteeredAgents(project: Society): Society {
  const agents = Object.entries(agentMinds(project.id)).filter(([id, mind]) => steers({ ...defaultMind, ...mind })
    && project.people.some((person) => person.id === id)).map(([id]) => id).sort();
  return agents.length ? { ...project, liveSession: { ...project.liveSession, agents } } : project;
}

const workers = new Map<string, Worker>();
const listeners = new Set<(projectId: string, event: MindEvent) => void>();
const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
let asked = 0;

/** The mind worker for a society, created on first use. */
export function mindWorker(projectId: string): Worker {
  let worker = workers.get(projectId);
  if (!worker) {
    worker = new Worker(new URL("../../../scripts/mind-session-worker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", (message: MessageEvent<{ kind?: string; id?: number; ok?: boolean; value?: unknown; error?: string }>) => {
      const data = message.data;
      if (data.kind === "reply" && typeof data.id === "number") {
        const pending = waiting.get(data.id);
        waiting.delete(data.id);
        if (data.ok) pending?.resolve(data.value);
        else pending?.reject(Error(data.error ?? "The mind worker failed."));
        return;
      }
      if (data.kind !== "act" && data.kind !== "voice" && data.kind !== "say" && data.kind !== "state") return;
      const event = data as MindEvent;
      if (event.kind === "act" && event.go && event.agent) window.dispatchEvent(new CustomEvent("noopolis-mind-go", { detail: { actor: event.agent, ...event.go } }));
      if (event.kind === "voice" || event.kind === "say") window.dispatchEvent(new CustomEvent("noopolis-mind-voice", { detail: { agent: event.agent, text: event.text } }));
      if (event.kind === "state") window.dispatchEvent(new CustomEvent("noopolis-mind-hold", { detail: event.holding === true }));
      for (const listener of listeners) listener(projectId, event);
    });
    workers.set(projectId, worker);
  }
  return worker;
}

export function onMindEvent(listener: (projectId: string, event: MindEvent) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

type Ask =
  | { op: "history" | "memories"; agent: string }
  | { op: "edit-memory"; agent: string; memoryId: string; text: string }
  | { op: "add-memory"; agent: string; text: string };

export function askMind(projectId: string, request: Ask): Promise<unknown> {
  asked += 1;
  const id = asked;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    mindWorker(projectId).postMessage({ type: "ask", id, ...request });
  });
}

const SHOP = /market|bakery|pharmacy|grocery|shop|store|cafe/i;

/** The places a mind may go: homes, shops, parks and workplaces, as the live world names them. */
function mindPlaces(project: Society): { id: string; name: string; kind: "home" | "shop" | "park" | "work" }[] {
  const teams = project.teams.filter((team) => team.groupType !== "Circle" && team.id !== project.rootGroupId).map((team) => ({
    id: team.id, name: team.name, kind: team.groupType === "Household" ? "home" as const : SHOP.test(team.name) ? "shop" as const : "work" as const,
  }));
  return [...teams, ...(project.outdoorPlaces ?? []).map((place) => ({ id: place.id, name: place.name, kind: "park" as const }))];
}

/** The configured model each LLM agent runs on: its own (its exported model id), else the run's default. */
export function agentModels(project: Society, fallback: string): { models: Record<string, RunModel>; missing: string[] } {
  const minds = agentMinds(project.id), state = readProviders();
  const models: Record<string, RunModel> = {}, missing: string[] = [];
  for (const person of project.people) {
    if ({ ...defaultMind, ...minds[person.id] }.body !== "llm" || !minds[person.id]) continue;
    const own = readAgentModel(person);
    const run = agentRunModel(own ? modelRef(own.provider, own.name) : undefined, fallback, state);
    if (run) models[person.id] = run;
    else missing.push(person.name);
  }
  return { models, missing };
}

/** Starts every agent whose mind was set in its profile. The city clock keeps running unless `wait` is set. */
export function startProfileRun(project: Society, options: { model: string; wait: boolean }): number {
  const minds = agentMinds(project.id);
  const homes = new Set(project.teams.filter((team) => team.groupType === "Household").map((team) => team.id));
  const agents = project.people.filter((person) => minds[person.id]).map((person) => ({
    id: person.id, name: person.name, role: person.role, ...defaultMind, ...minds[person.id],
    home: person.trips?.[0]?.from ?? person.teamIds?.find((id) => homes.has(id)) ?? "",
  }));
  const { models } = agentModels(project, options.model);
  const narrator = agentRunModel(undefined, options.model);
  const local = [...Object.values(models), narrator].some((run) => run?.source === "browser");
  listen();
  running.add(project.id);
  const message = { type: "society", agents, places: mindPlaces(project), models, narrator, wait: options.wait, seed: project.id, beatMs: 1500 };
  if (local) {
    const port = localModelsPort();
    mindWorker(project.id).postMessage(message, [port]);
  } else mindWorker(project.id).postMessage(message);
  const note = frames.get(project.id);
  if (note) workers.get(project.id)?.postMessage({ type: "society-world", observation: { time: note.time, minute: minuteOf(note.time), agents: note.agents } });
  return agents.length;
}

export function stopProfileRun(projectId: string): void {
  running.delete(projectId);
  workers.get(projectId)?.postMessage({ type: "society-stop" });
}
