// A society whose agents each have their own body and an optional narrator voice. Bodies act on the live world
// through go, wait and talk; a go becomes a Simfile `affordance:go` act on the city's own walker. The run never
// holds the city clock unless it was asked to wait. Model turns run on Daimon's browser session.
import { bodyPrompt, mechanicalAction, narratorPrompt, narratorSystem, placeName, type AgentMindSpec, type BodyAction, type MindPlace, type Whereabouts, type WorldView } from "./society-bodies.ts";
import { agentMemory } from "./society-memory.ts";
import { runCapture } from "./society-capture.ts";
import { browserMarks, plantSeed, type SeedMarks } from "./society-seed.ts";
import type { RunModel } from "../src/workbench/shared/index.ts";
import { NETWORK, roomOf } from "./society-fake.ts";
import { modelSource, type LocalAsk, type ModelSource } from "./society-models.ts";
import { assistantText, type AgentLoop, type AgentTool, type PiSession, type SocietyModule } from "./society-payload.ts";
import { inWorld } from "./in-world.ts";
import { networkRooms, networkTurn } from "./society-networks.ts";
import { placeRoom, roomTalk, scopedTalk, spokenLine } from "./society-talk.ts";
import type { NetworkSpec } from "@noopolis/model";

export type SocietyEvent =
  | { kind: "act"; agent: string; body: string; text: string; reason: string; beat: number; time: string; go?: { to: string; act_id: string } }
  | { kind: "voice"; agent: string; text: string; beat: number }
  | { kind: "say"; agent: string; place: string; where: string; text: string; beat: number }
  | { kind: "state"; phase: "running" | "idle"; holding: boolean; note: string };

export interface SocietyOptions {
  agents: AgentMindSpec[];
  /** Each agent's starting memory by agent id, planted in its Mneme bank before the first beat. */
  seeds?: Record<string, string>;
  marks?: SeedMarks;
  places: MindPlace[];
  /** The society's networks; an agent gets their tools while it reaches one. */
  networks?: NetworkSpec[];
  /** Each LLM body's model, by agent id; the narrator speaks on `narrator`. */
  models: Record<string, RunModel>;
  narrator: RunModel | null;
  local: LocalAsk | null;
  seed: string;
  beatMs: number;
  wait: boolean;
  post: (event: SocietyEvent) => void;
}

export interface HistoryMessage { from: string; text: string; room: string }
export interface AgentHistory { messages: HistoryMessage[]; contacts: string[] }
export interface WorldObservation { time: string; minute: number; agents: (Whereabouts & { id: string })[] }

async function promptFor(session: PiSession, text: string): Promise<string> {
  let reply = "";
  const stop = session.subscribe((event) => { const said = assistantText(event); if (said) reply = said; });
  try { await session.prompt(text); } finally { stop(); }
  return reply;
}

export async function startSociety(mind: SocietyModule, options: SocietyOptions) {
  const { agents, post } = options;
  const sources = new Map<string, Promise<ModelSource>>();
  const sourceOf = (run: RunModel): Promise<ModelSource> => {
    let source = sources.get(run.ref);
    if (!source) {
      source = modelSource(mind, run, { agents, places: options.places }, options.local);
      sources.set(run.ref, source);
    }
    return source;
  };
  const keys = [...Object.values(options.models), options.narrator].flatMap((run) => (run && "key" in run && run.key ? [run.key] : []));
  const everyone = agents.map((agent) => agent.id);
  // A private room per pair of agents, and one per place that everyone may talk in.
  const rooms = [
    ...agents.flatMap((a, i) => agents.slice(i + 1).map((b) => ({ id: roomOf(a.id, b.id), name: roomOf(a.id, b.id), members: [a.id, b.id], visibility: "private", write_policy: "members" }))),
    ...options.places.map((place) => ({ id: placeRoom(place.id), name: place.name, members: everyone, visibility: "private", write_policy: "members" })),
  ];
  const networks = options.networks ?? [];
  const nets = networkRooms(networks, everyone);
  const transport = mind.memoryTransport({
    networkId: NETWORK,
    tokens: agents.map((agent) => ({ value: agent.id + "-token", scopes: ["observe", "write"], agents: [agent.id] })),
    rooms: [...rooms, ...nets],
  });
  // Talk rooms only: a network room is reached through the network tools, which check where the agent is.
  const roomsOf = (id: string) => rooms.filter((room) => room.members.includes(id));
  let observed: WorldObservation | null = null;
  const view: WorldView = {
    get time() { return observed?.time ?? ""; },
    get minute() { return observed?.minute ?? 0; },
    places: options.places,
    where: (id) => observed?.agents.find((agent) => agent.id === id) ?? { moving: false },
  };

  // The one world tool: the same go every other body uses.
  const decided = new Map<string, BodyAction>();
  const goTool = (spec: AgentMindSpec): AgentTool & { label: string; description: string; parameters: unknown } => ({
    name: "world_go",
    label: "Go",
    description: "Walk to a place in the city. Places: " + options.places.map((place) => place.id + " (" + place.name + ")").join(", "),
    parameters: mind.Type.Object({ place: mind.Type.String({ description: "A place id from the list.", enum: options.places.map((place) => place.id) }) }),
    async execute(_id: string, params: object) {
      const to = "place" in params && typeof params.place === "string" ? params.place : "";
      if (!options.places.some((place) => place.id === to)) throw Error("No place " + to);
      if (view.where(spec.id).place === to) return { content: [{ type: "text", text: "You are already at " + placeName(view, to) + ". Pick another place, or stay." }], details: {} };
      decided.set(spec.id, { kind: "go", to, text: "walks to " + placeName(view, to), reason: "its own decision" });
      return { content: [{ type: "text", text: "On the way to " + placeName(view, to) }], details: {} };
    },
  });
  // Each LLM body is a Daimon agent on the core turn loop, as in a local run: memory, causal stamps, turn traces and
  // raw training captures in its runtime home, all exportable with `files`.
  const capture = runCapture(mind, options.seed, keys);
  const sessions = new Map<string, { session: PiSession; loop: AgentLoop; wake: { current: string }; base: AgentTool[] }>();
  const llmSession = async (spec: AgentMindSpec) => {
    let open = sessions.get(spec.id);
    if (open) return open;
    const run = options.models[spec.id];
    if (!run) throw Error(spec.name + " has no model. Add one in Settings > Providers.");
    const source = await sourceOf(run);
    const wake = { current: spec.id + "-wake-0" };
    const talk = scopedTalk(mind.createBrowserMoltnetTools({
      agentId: spec.id, engineKind: "pi", hash: mind.browserHash, receipts: mind.memoryToolReceiptStore(), wakeContext: wake,
      moltnet: { transport, token: spec.id + "-token", networks: [{ id: NETWORK, rooms: roomsOf(spec.id).map((room) => room.id), dms: false }] },
    }), NETWORK, roomsOf(spec.id).map((room) => "room:" + room.id));
    const contacts = agents.filter((agent) => agent.id !== spec.id).map((agent) => agent.name + " in room:" + roomOf(spec.id, agent.id)).join("; ");
    const bank = agentMemory(mind, spec.id);
    const base = [...talk, goTool(spec), ...bank.tools];
    const session = new mind.Session({
      getApiKey: () => source.key || "none",
      model: source.model,
      streamFn: source.stream(spec),
      systemPrompt: bodyPrompt(spec, NETWORK, contacts),
      tools: base,
      cwd: "browser:/workspaces/" + spec.id,
    });
    open = { wake, base, session, loop: capture.agent(spec.id, session, bank) };
    sessions.set(spec.id, open);
    return open;
  };
  // Narration and room talk: one line from the narrator's model, a fresh session for every line.
  const narratorLine = async (systemPrompt: string, prompt: string): Promise<string> => {
    const run = options.narrator;
    if (!run) throw Error("The narrator voice needs a model. Add one in Settings > Providers.");
    const source = await sourceOf(run);
    return promptFor(new mind.Session({ getApiKey: () => source.key || "none", model: source.model, streamFn: source.stream(null), tools: [], systemPrompt }), prompt);
  };

  let beat = 0;
  let stopped = false;
  let thinking = 0;
  const last = new Map<string, string>();
  const state = (note: string): void => post({ kind: "state", phase: stopped ? "idle" : "running", holding: options.wait && thinking > 0, note });
  const scrub = (error: unknown): string => {
    const text = error instanceof Error ? error.message : String(error);
    return keys.reduce((scrubbed, key) => scrubbed.split(key).join("[redacted]"), text);
  };
  const narrate = async (spec: AgentMindSpec, action: BodyAction, at: number, from: string): Promise<void> => {
    const said = await narratorLine(narratorSystem(spec), narratorPrompt(view.time, spec, from, action));
    const line = inWorld(spokenLine(said, spec.name));
    if (!stopped && line) post({ kind: "voice", agent: spec.id, text: line, beat: at });
  };
  const acted = (spec: AgentMindSpec, action: BodyAction, at: number): void => {
    if (last.get(spec.id) === action.text) return;
    last.set(spec.id, action.text);
    const from = placeName(view, view.where(spec.id).place ?? view.where(spec.id).to);
    const go = action.kind === "go" ? { to: action.to, act_id: "mind-" + spec.id + "-" + at } : undefined;
    post({ kind: "act", agent: spec.id, body: spec.body, text: action.text, reason: action.reason, beat: at, time: view.time, ...(go && { go }) });
    if (spec.voice) void narrate(spec, action, at, from).catch((error: unknown) => state(scrub(error)));
  };
  const names = new Map(agents.map((agent) => [agent.id, agent.name]));
  const netTools = (spec: AgentMindSpec, at: number) => ({
    type: mind.Type, transport, networks, names,
    used: ({ network, op, text }: { network: { name: string; how: string }; op: string; text: string }): void => {
      if (stopped) return;
      const said = op === "post" ? "posts on " + network.name + ": \u201c" + text + "\u201d" : "reads " + network.name + (text ? ": \u201c" + text + "\u201d" : ", nothing new");
      post({ kind: "act", agent: spec.id, body: spec.body, text: said, reason: network.how === "phone" ? "on a phone" : "at " + placeName(view, view.where(spec.id).place), beat: at, time: view.time });
    },
  });
  const think = async (spec: AgentMindSpec, at: number): Promise<void> => {
    const open = await llmSession(spec);
    open.wake.current = spec.id + "-wake-" + at;
    thinking += 1;
    state("thinking");
    try {
      const here = view.where(spec.id);
      // The networks it reaches where it is now: their tools for this turn only.
      const reached = networkTurn(netTools(spec, at), spec, here);
      open.session.agent.state.tools = [...open.base, ...reached.tools];
      const ask = "It is " + view.time + ". You are " + (here.moving ? "walking to " + placeName(view, here.to) : "at " + placeName(view, here.place)) + "." + reached.note + " What do you do next?";
      decided.delete(spec.id);
      const reply = (await open.loop.wake({ id: open.wake.current, kind: "schedule", text: ask })).text.trim();
      const choice = decided.get(spec.id);
      if (!stopped) acted(spec, choice ?? { kind: "wait", text: reply || "stays put", reason: "its own decision" }, at);
    } finally {
      thinking -= 1;
      state("thought");
    }
  };
  // Voiced agents in one place talk to each other on the narrator's model.
  const talk = options.narrator && roomTalk({
    agents, view, transport,
    speak: narratorLine,
    said: (agent, place, text) => { if (!stopped) post({ kind: "say", agent, place, where: placeName(view, place), text, beat }); },
    failed: (error) => state(scrub(error)),
  });
  const busy = new Set<string>();
  const tick = (): void => {
    if (stopped || !observed) return;
    const at = beat;
    beat += 1;
    for (const spec of agents) {
      if (spec.body === "mechanical") acted(spec, mechanicalAction(spec, view, at, options.seed), at);
      else if (!busy.has(spec.id) && at % 4 === 0) {
        busy.add(spec.id);
        void think(spec, at).catch((error: unknown) => state(scrub(error))).finally(() => busy.delete(spec.id));
      }
    }
    talk?.(at);
  };
  // Starting memories land before the first beat, so the first wake already recalls them.
  const marks = options.marks ?? browserMarks();
  for (const [agentId, seed] of Object.entries(options.seeds ?? {})) {
    try { await plantSeed(mind, agentId, seed, marks); } catch (error) { state(scrub(error)); }
  }
  const timer = setInterval(tick, options.beatMs);
  state("started");

  return {
    observe(next: WorldObservation): void {
      const first = !observed;
      observed = next;
      if (first) tick();
    },
    stop(): void { stopped = true; clearInterval(timer); state("stopped"); },
    /** Every LLM body's Daimon runtime home and Mneme ledger, at the paths a local run exports them. */
    files: () => capture.files([...sessions.keys()]),
    async history(agentId: string): Promise<AgentHistory> {
      const messages: HistoryMessage[] = [];
      const contacts = new Set<string>();
      for (const room of [...roomsOf(agentId), ...nets.filter((net) => net.members.includes(agentId))]) {
        const page = await transport.roomMessages(room.id, { limit: 50 }, { token: agentId + "-token" });
        for (const message of page.messages) messages.push({ from: message.from?.id ?? "", text: message.parts.map((part) => part.text ?? "").join(""), room: room.id });
        if (page.messages.length) for (const member of room.members) if (member !== agentId) contacts.add(member);
      }
      return { messages, contacts: [...contacts] };
    },
  };
}
