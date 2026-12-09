// One worker for a society. Every actor kind loads the organization from the payload.
// `tick` is the organization's decision tick: it moves on once that tick's minds answer. The city clock is apart
// and runs on while a mind thinks; `holding` asks it to stop only when the run waits for agents.
import { handleSociety, type SocietyRequest } from "./society-worker.ts";
type Mode = "deterministic" | "stochastic" | "llm";
type Action = { type: "say"; network: string; room: string; text: string } | { type: "set"; variable: string; value: number } | { type: "wait" };
type Wake = { decision_id: string; agent: string; tick: number };

const TEXT = "Please print the evening edition.";
const post = (message: object): void => self.postMessage(message);
let stopped = false;

type Line = { agent: string; text: string };
const spoken = (action: Action): Line | null => {
  if (action.type === "say") return { agent: "mara", text: action.text };
  if (action.type === "set") return { agent: "kit", text: "Set " + action.variable + " to " + action.value };
  return null;
};

const scripted = (mode: Mode): unknown[] => [
  { agent: "mara", choices: [{ action: { type: "say", network: "local", room: "floor", text: TEXT }, weight: mode === "stochastic" ? 3 : 1 }], id: "mara-speak", tick: 0 },
  { agent: "ivy", choices: [{ action: { type: "wait" }, weight: 1 }, ...(mode === "stochastic" ? [{ action: { type: "wait" }, weight: 1 }] : [])], id: "ivy-holds", tick: 0 },
  { agent: "kit", choices: [{ action: { type: "set", variable: "printed", value: 1 }, weight: 1 }], id: "kit-act", tick: 1, when: { message: { network: "local", room: "floor", from: "mara" } } },
];

const minds = (): unknown[] => [
  { type: "mind", agent: "mara", id: "mara-speak", tick: 0 },
  { agent: "ivy", choices: [{ action: { type: "wait" }, weight: 1 }], id: "ivy-holds", tick: 0 },
  { type: "mind", agent: "kit", id: "kit-act", tick: 1, when: { message: { network: "local", room: "floor", from: "mara" } } },
];

async function runScripted(mode: Mode, key: string, wait: boolean): Promise<void> {
  const mind = await import("./mind-payload-browser.ts").then((mod) => mod.loadMindModule());
  const organization = (mind.createBrowserOrganization as (files: object, options: object) => {
    step: (tick: number) => { actions: Action[]; wakes: Wake[] };
    resolve: (id: string, actions: Action[], tick: number) => { actions: Action[] };
  })((mind.pilotFiles as (decisions: unknown[]) => object)(mode === "llm" ? minds() : scripted(mode)), { seed: "evening" });
  let tick = 0;
  let held: { actions: Action[]; wakes: Wake[] } | null = null;
  const lines: Line[] = [];
  const emit = (phase: "idle" | "running" | "waiting", holding: boolean, note: string, agent = ""): void => {
    if (stopped) return;
    post({ phase, agent, holding: wait && holding, tick, note, lines: lines.slice() });
  };
  const step = (): void => {
    if (stopped) return;
    if (held) { emit("waiting", true, wait ? "holding" : "thinking", held.wakes[0]?.agent ?? ""); return; }
    const result = organization.step(tick);
    for (const action of result.actions) { const line = spoken(action); if (line) lines.push(line); }
    if (result.wakes.length > 0) { held = result; emit("waiting", true, wait ? "holding" : "thinking", result.wakes[0]?.agent ?? ""); return; }
    tick += 1;
    emit("running", false, result.actions.map((action) => action.type).join(" "));
  };
  if (mode !== "llm") {
    step();
    step();
    emit("idle", false, "done");
    return;
  }
  step();
  const streamFn = (() => {
    let turn = 0;
    return () => {
      turn += 1;
      const stream = (mind.createAssistantMessageEventStream as () => { push: (event: unknown) => void; end: (message: unknown) => void })();
      const message = (mind.fauxAssistantMessage as (content: unknown) => unknown)(turn === 1
        ? [{ type: "toolCall", id: "call-send", name: "moltnet_send", arguments: { network: "local", target: "room:floor", text: TEXT } }]
        : [{ type: "text", text: "sent" }]);
      setTimeout(() => { stream.push({ type: "done", reason: "stop", message }); stream.end(message); }, turn === 1 ? 2500 : 0);
      return stream;
    };
  })();
  const model = (mind.registerFauxProvider as () => { getModel: () => unknown })().getModel();
  const transport = (mind.memoryTransport as (options: object) => { roomMessages: (id: string, page: object, call: object) => Promise<{ messages: { parts: { text?: string }[] }[] }> })({
    networkId: "local",
    tokens: [
      { value: "mara-token", scopes: ["write"], agents: ["mara"] },
      { value: "kit-token", scopes: ["observe", "write"], agents: ["kit"] },
    ],
    rooms: [{ id: "floor", name: "floor", members: ["mara", "kit"], visibility: "public", write_policy: "members" }],
  });
  const toolsFor = (agent: string, token: string, wake: string) => (mind.createBrowserMoltnetTools as (options: object) => { name: string; execute: (id: string, params: object) => Promise<{ details: { messages?: { parts: { text?: string }[] }[] } }> }[])({
    agentId: agent,
    engineKind: "pi",
    hash: mind.browserHash,
    receipts: (mind.memoryToolReceiptStore as () => unknown)(),
    wakeContext: { current: wake },
    moltnet: { transport, token, networks: [{ id: "local", rooms: ["floor"], dms: false }] },
  });
  const session = new (mind.SessionPiBrowserSession as new (options: object) => { prompt: (text: string) => Promise<void> })({
    getApiKey: () => key,
    model,
    streamFn,
    systemPrompt: "You are Mara.",
    tools: toolsFor("mara", "mara-token", "mara-speak"),
  });
  await session.prompt("Wake.");
  const sent = await transport.roomMessages("floor", { limit: 10 }, { token: "kit-token" });
  if (!sent.messages.some((message) => message.parts.some((part) => part.text === TEXT))) throw Error("Moltnet did not deliver Mara's message");
  if (stopped) return;
  organization.resolve("mara-speak", [{ type: "say", network: "local", room: "floor", text: TEXT }], tick);
  lines.push({ agent: "mara", text: TEXT });
  held = null;
  tick += 1;
  emit("running", false, "mara said", "mara");
  step();
  const read = toolsFor("kit", "kit-token", "kit-act").find((tool) => tool.name === "moltnet_read");
  const page = await read?.execute("read-1", { network: "local", target: "room:floor" });
  if (!page?.details.messages?.some((message) => message.parts.some((part) => part.text === TEXT))) throw Error("Kit missed the message");
  if (stopped) return;
  organization.resolve("kit-act", [{ type: "set", variable: "printed", value: 1 }], tick);
  lines.push({ agent: "kit", text: "Set printed to 1" });
  held = null;
  tick += 1;
  emit("running", false, "kit printed", "kit");
  await new Promise((resolve) => setTimeout(resolve, 2000));
  emit("idle", false, "done");
}

const workers = new Map<string, Promise<void>>();
type Start = { type: "start" | "stop"; societyId: string; mode: Mode; key: string; wait?: boolean };
self.onmessage = (event: MessageEvent<Start | SocietyRequest>) => {
  if (handleSociety(event.data, post, event.ports)) return;
  const data = event.data as Start;
  if (data.type === "stop") {
    stopped = true;
    workers.clear();
    post({ phase: "idle", agent: "", holding: false, tick: 0, note: "stopped", lines: [] });
    return;
  }
  if (data.type !== "start") return;
  const { societyId, mode } = data;
  if (workers.has(societyId)) { post({ phase: "running", agent: "", holding: false, tick: 0, note: "already running", lines: [] }); return; }
  const key = data.key;
  const run = runScripted(mode, key, data.wait === true).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    post({ phase: "idle", agent: "", holding: false, tick: 0, note: key ? message.split(key).join("[redacted]") : message, lines: [] });
  });
  workers.set(societyId, run);
};
