// A society whose agents each have their own body and an optional narrator voice. It never holds the city clock
// unless the run asks to wait. Model turns run on Daimon's browser session with Moltnet and Mneme tools.
import { habitAction, mechanicalAction, type AgentMindSpec, type BodyAction } from "./society-bodies.ts";
import { agentMemory, registerArgs, withMemoryTurn } from "./society-memory.ts";
import { assistantText, lastUserText, type PiSession, type SocietyModule, type StreamFn } from "./society-payload.ts";

export type SocietyEvent =
  | { kind: "act"; agent: string; body: string; text: string; reason: string; beat: number }
  | { kind: "voice"; agent: string; text: string; beat: number }
  | { kind: "state"; phase: "running" | "idle"; holding: boolean; note: string };

export interface SocietyOptions {
  agents: AgentMindSpec[];
  key: string;
  model: string;
  seed: string;
  beatMs: number;
  wait: boolean;
  post: (event: SocietyEvent) => void;
}

export interface HistoryMessage { from: string; text: string; room: string }
export interface AgentHistory { messages: HistoryMessage[]; contacts: string[] }

const NETWORK = "local";
const roomOf = (a: string, b: string): string => [a, b].sort().join("--");
const firstName = (name: string): string => name.split(" ")[0] ?? name;

/** The fake model: a body turn sends one message, notes it in memory, then says where it goes. A narrator echoes. */
function fakeStream(mind: SocietyModule, spec: AgentMindSpec | null, peer: AgentMindSpec | null): StreamFn {
  let turn = 0;
  return (_model, context) => {
    turn += 1;
    const stream = mind.createAssistantMessageEventStream();
    const asked = lastUserText(context);
    let content: unknown[];
    if (!spec) {
      const action = /Action: (.*)\nReason: (.*)/.exec(asked);
      content = [{ type: "text", text: action ? cap(action[1] ?? "") + ", since " + (action[2] ?? "") + "." : "Keeps going." }];
    } else if (turn === 1 && peer) {
      const text = "Hi " + firstName(peer.name) + ", meet me at the market at noon?";
      content = [{ type: "toolCall", id: "send-" + turn, name: "moltnet_send", arguments: { network: NETWORK, target: "room:" + roomOf(spec.id, peer.id), text } }];
    } else if (turn === 2 && peer) {
      content = [{ type: "toolCall", id: "note-" + turn, name: "memory_register", arguments: registerArgs("Asked " + peer.name + " to meet at the market at noon.") }];
    } else {
      content = [{ type: "text", text: "Heads to the market to meet " + (peer ? firstName(peer.name) : "a friend") + "." }];
    }
    const message = mind.fauxAssistantMessage(content);
    queueMicrotask(() => { stream.push({ type: "done", reason: "stop", message }); stream.end(message); });
    return stream;
  };
}

const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

async function promptFor(session: PiSession, text: string): Promise<string> {
  let reply = "";
  const stop = session.subscribe((event) => { const said = assistantText(event); if (said) reply = said; });
  try { await session.prompt(text); } finally { stop(); }
  return reply;
}

export async function startSociety(mind: SocietyModule, options: SocietyOptions) {
  const { agents, post } = options;
  const [provider = "faux", modelId = "faux-1"] = options.model.split("/");
  const fake = provider === "faux";
  const model = fake ? mind.registerFauxProvider().getModel() : await mind.resolveBrowserModel({ provider, model: modelId });
  const streamFor = (spec: AgentMindSpec | null, peer: AgentMindSpec | null): StreamFn => (fake ? fakeStream(mind, spec, peer) : mind.streamSimple);
  const rooms = agents.flatMap((a, i) => agents.slice(i + 1).map((b) => ({ id: roomOf(a.id, b.id), name: roomOf(a.id, b.id), members: [a.id, b.id], visibility: "private", write_policy: "members" })));
  const transport = mind.memoryTransport({
    networkId: NETWORK,
    tokens: agents.map((agent) => ({ value: agent.id + "-token", scopes: ["observe", "write"], agents: [agent.id] })),
    rooms,
  });
  const roomsOf = (id: string) => rooms.filter((room) => room.members.includes(id));
  const sessions = new Map<string, { session: PiSession; wake: { current: string } }>();
  const llmSession = (spec: AgentMindSpec) => {
    let open = sessions.get(spec.id);
    if (open) return open;
    const peer = agents.find((agent) => agent.id !== spec.id) ?? null;
    const wake = { current: spec.id + "-wake-0" };
    const tools = [
      ...mind.createBrowserMoltnetTools({
        agentId: spec.id,
        engineKind: "pi",
        hash: mind.browserHash,
        receipts: mind.memoryToolReceiptStore(),
        wakeContext: wake,
        moltnet: { transport, token: spec.id + "-token", networks: [{ id: NETWORK, rooms: roomsOf(spec.id).map((room) => room.id), dms: false }] },
      }),
    ];
    const contacts = agents.filter((agent) => agent.id !== spec.id).map((agent) => agent.name + " in room:" + roomOf(spec.id, agent.id)).join("; ");
    open = {
      wake,
      session: new mind.Session({
        getApiKey: () => options.key,
        model,
        streamFn: streamFor(spec, peer),
        systemPrompt: "You are " + spec.name + ", living in a city. Decide what to do next and move. Talk to people on Moltnet network " + NETWORK + ": " + contacts + ". Keep what matters in memory. End with one line saying where you go.",
        tools: [...tools, ...agentMemory(mind, spec.id).tools],
      }),
    };
    sessions.set(spec.id, open);
    return open;
  };
  const narrator = new mind.Session({
    getApiKey: () => options.key,
    model,
    streamFn: streamFor(null, null),
    systemPrompt: "You narrate a city. Say in one short line, under 80 characters, what the person just did and why. No preamble.",
    tools: [],
  });

  let beat = 0;
  let stopped = false;
  let thinking = 0;
  const last = new Map<string, string>();
  const state = (note: string): void => post({ kind: "state", phase: stopped ? "idle" : "running", holding: options.wait && thinking > 0, note });

  const narrate = async (spec: AgentMindSpec, action: BodyAction, at: number): Promise<void> => {
    const line = await promptFor(narrator, spec.name + " (" + spec.body + " body)\nAction: " + action.text + "\nReason: " + action.reason);
    if (!stopped && line) post({ kind: "voice", agent: spec.id, text: line.split("\n")[0]?.slice(0, 96) ?? line, beat: at });
  };
  const acted = (spec: AgentMindSpec, action: BodyAction, at: number): void => {
    if (last.get(spec.id) === action.text) return;
    last.set(spec.id, action.text);
    post({ kind: "act", agent: spec.id, body: spec.body, text: action.text, reason: action.reason, beat: at });
    if (spec.voice) void narrate(spec, action, at).catch((error: unknown) => state(scrub(error)));
  };
  const scrub = (error: unknown): string => {
    const text = error instanceof Error ? error.message : String(error);
    return options.key ? text.split(options.key).join("[redacted]") : text;
  };
  const think = async (spec: AgentMindSpec, at: number): Promise<void> => {
    const open = llmSession(spec);
    open.wake.current = spec.id + "-wake-" + at;
    thinking += 1;
    state("thinking");
    try {
      const reply = await withMemoryTurn(mind, spec.id, "schedule", "It is beat " + at + ". What do you do next?", async (_bank, prompt) => promptFor(open.session, prompt));
      if (!stopped) acted(spec, { text: reply || "keeps going", reason: "its own decision" }, at);
    } finally {
      thinking -= 1;
      state("thought");
    }
  };
  const busy = new Set<string>();
  const tick = (): void => {
    if (stopped) return;
    const at = beat;
    beat += 1;
    for (const spec of agents) {
      if (spec.body === "mechanical") acted(spec, mechanicalAction(spec, at, options.seed), at);
      else if (spec.body === "custom") acted(spec, habitAction(spec, at), at);
      else if (!busy.has(spec.id) && at % 4 === 0) {
        busy.add(spec.id);
        void think(spec, at).catch((error: unknown) => state(scrub(error))).finally(() => busy.delete(spec.id));
      }
    }
  };
  const timer = setInterval(tick, options.beatMs);
  tick();
  state("started");

  return {
    stop(): void { stopped = true; clearInterval(timer); state("stopped"); },
    async history(agentId: string): Promise<AgentHistory> {
      const messages: HistoryMessage[] = [];
      const contacts = new Set<string>();
      for (const room of roomsOf(agentId)) {
        const page = await transport.roomMessages(room.id, { limit: 50 }, { token: agentId + "-token" });
        for (const message of page.messages) {
          const text = message.parts.map((part) => part.text ?? "").join("");
          messages.push({ from: message.from?.id ?? "", text, room: room.id });
        }
        if (page.messages.length) for (const member of room.members) if (member !== agentId) contacts.add(member);
      }
      return { messages, contacts: [...contacts] };
    },
  };
}
