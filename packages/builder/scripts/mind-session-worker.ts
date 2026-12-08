// One worker for a society. Every actor kind loads the organization from the payload.
type Mode = "deterministic" | "stochastic" | "llm";
type Action = { type: "say"; network: string; room: string; text: string } | { type: "set"; variable: string; value: number } | { type: "wait" };
type Wake = { decision_id: string; agent: string; tick: number };

const TEXT = "Please print the evening edition.";
const post = (message: object): void => self.postMessage(message);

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

async function runScripted(mode: Mode, key: string): Promise<void> {
  const mind = await import("./mind-payload-browser.ts").then((mod) => mod.loadMindModule());
  const organization = (mind.createBrowserOrganization as (files: object, options: object) => {
    step: (tick: number) => { actions: Action[]; wakes: Wake[] };
    resolve: (id: string, actions: Action[], tick: number) => { actions: Action[] };
  })((mind.pilotFiles as (decisions: unknown[]) => object)(mode === "llm" ? minds() : scripted(mode)), { seed: "evening" });
  let tick = 0;
  let held: { actions: Action[]; wakes: Wake[] } | null = null;
  const emit = (holding: boolean, note: string): void => post({ type: "status", holding, tick, note, mode });
  const step = (): void => {
    if (held) { emit(true, "holding"); return; }
    const result = organization.step(tick);
    if (result.wakes.length > 0) { held = result; emit(true, "holding"); return; }
    tick += 1;
    emit(false, result.actions.map((action) => action.type).join(" "));
  };
  if (mode !== "llm") {
    step();
    step();
    emit(false, "done");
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
      queueMicrotask(() => { stream.push({ type: "done", reason: "stop", message }); stream.end(message); });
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
  organization.resolve("mara-speak", [{ type: "say", network: "local", room: "floor", text: TEXT }], tick);
  held = null;
  tick += 1;
  emit(false, "mara said");
  step();
  const read = toolsFor("kit", "kit-token", "kit-act").find((tool) => tool.name === "moltnet_read");
  const page = await read?.execute("read-1", { network: "local", target: "room:floor" });
  if (!page?.details.messages?.some((message) => message.parts.some((part) => part.text === TEXT))) throw Error("Kit missed the message");
  organization.resolve("kit-act", [{ type: "set", variable: "printed", value: 1 }], tick);
  held = null;
  tick += 1;
  emit(false, "kit printed");
}

const workers = new Map<string, Promise<void>>();
self.onmessage = (event: MessageEvent<{ type: "start"; societyId: string; mode: Mode; key: string }>) => {
  if (event.data.type !== "start") return;
  const { societyId, mode } = event.data;
  if (workers.has(societyId)) { post({ type: "status", holding: false, tick: 0, note: "already running", mode }); return; }
  const key = event.data.key;
  const run = runScripted(mode, key).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    post({ type: "status", holding: false, tick: 0, note: key ? message.split(key).join("[redacted]") : message, mode });
  });
  workers.set(societyId, run);
};
