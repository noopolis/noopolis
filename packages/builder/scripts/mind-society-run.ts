// One society on the bundled session, harness, Moltnet and Spawnfile. The model stream is fake unless live.
import { loadMindModule, mindProvenance, type MindModule } from "./mind-payload.ts";

const TEXT = "Please print the evening edition.";

export interface MindSocietyReport {
  ok: true;
  layers: Record<string, string>;
  tick: number;
  frames: unknown[][];
  messages: number;
  provenance: ReturnType<typeof mindProvenance>;
}

const fauxStream = (mind: MindModule) => {
  let modelTurn = 0;
  return () => {
    modelTurn += 1;
    const stream = mind.createAssistantMessageEventStream();
    const message = mind.fauxAssistantMessage(modelTurn === 1
      ? [{ type: "toolCall", id: "call-send", name: "moltnet_send", arguments: { network: "local", target: "room:floor", text: TEXT } }]
      : [{ type: "text", text: "sent" }]);
    queueMicrotask(() => {
      stream.push({ type: "start", partial: message });
      stream.push({ type: "done", reason: "stop", message });
      stream.end(message);
    });
    return stream;
  };
};

const agentTools = (mind: MindModule, transport: object, agentId: string, token: string, wake: string) => {
  if (!mind.createBrowserMoltnetTools || !mind.memoryToolReceiptStore || !mind.browserHash) return mind.roomTools(transport, token, agentId);
  return mind.createBrowserMoltnetTools({
    agentId,
    engineKind: "pi",
    hash: mind.browserHash,
    receipts: mind.memoryToolReceiptStore(),
    wakeContext: { current: wake },
    moltnet: { transport, token, networks: [{ id: "local", rooms: ["floor"], dms: false }] },
  });
};

export async function runMindSociety(options: { live: boolean; key: string; provider?: string; model?: string }): Promise<MindSocietyReport> {
  const mind = await loadMindModule();
  const transport = mind.memoryTransport({
    networkId: "local",
    tokens: [
      { value: "mara-token", scopes: ["write"], agents: ["mara"] },
      { value: "kit-token", scopes: ["observe", "write"], agents: ["kit"] },
    ],
    rooms: [{ id: "floor", name: "floor", members: ["mara", "kit"], visibility: "public", write_policy: "members" }],
  });
  const organization = mind.createBrowserOrganization(mind.pilotFiles([
    { type: "mind", agent: "mara", id: "mara-speak", tick: 0 },
    { agent: "ivy", choices: [{ action: { type: "wait" }, weight: 1 }], id: "ivy-holds", tick: 0 },
    { type: "mind", agent: "kit", id: "kit-act", tick: 1, when: { message: { network: "local", room: "floor", from: "mara" } } },
  ]), { seed: "evening" });
  const frames: unknown[][] = [];
  let tick = 0;
  let held: { actions: unknown[]; messages: unknown[]; wakes: { decision_id: string }[] } | null = null;
  const step = () => {
    if (held) return { holding: true as const, tick };
    const result = organization.step(tick);
    if (result.wakes.length > 0) { held = result; return { holding: true as const, tick }; }
    frames.push(result.actions);
    tick += 1;
    return { holding: false as const, tick };
  };
  const settle = (id: string, actions: unknown[]) => {
    if (!held) throw Error("no wake");
    const answered = organization.resolve(id, actions, tick);
    held = {
      actions: [...held.actions, ...answered.actions],
      messages: [...held.messages, ...answered.messages],
      wakes: held.wakes.filter((wake) => wake.decision_id !== id),
    };
    if (held.wakes.length > 0) return { holding: true as const };
    frames.push(held.actions);
    held = null;
    tick += 1;
    return { holding: false as const };
  };

  const first = step();
  if (!first.holding || first.tick !== 0) throw Error("clock moved before the mind answered");
  const budget = new mind.RunBudget({ maxTurns: 4 });
  budget.beginTurn();
  const provider = options.provider ?? "faux";
  const modelId = options.model ?? "faux-1";
  const streamFn = options.live ? mind.streamSimple : fauxStream(mind);
  const resolveModel = options.live
    ? (selection: { provider: string; model: string }) => mind.resolveBrowserModel(selection)
    : async () => mind.registerFauxProvider().getModel();
  const opened = await mind.createPiBrowserMind({ provider, model: modelId }, { streamFn, resolveModel })({
    apiKey: () => options.key,
    budget,
    instructions: "You are Mara.",
  });
  if (opened.session.inner?.constructor.name !== "PiBrowserSession") throw Error("harness did not open a PiBrowserSession");
  const session = new mind.SessionPiBrowserSession({
    getApiKey: () => options.key,
    model: await resolveModel({ provider, model: modelId }),
    streamFn,
    systemPrompt: "You are Mara.",
    tools: agentTools(mind, transport, "mara", "mara-token", "mara-speak"),
  });
  await session.prompt("Wake.");
  const sent = await transport.roomMessages("floor", { limit: 10 }, { token: "kit-token" });
  if (!sent.messages.some((message) => message.parts.some((part) => part.text === TEXT))) throw Error("Moltnet did not deliver Mara's message");
  settle("mara-speak", [{ type: "say", network: "local", room: "floor", text: TEXT }]);
  const second = step();
  if (!second.holding || tick !== 1) throw Error("barrier did not hold for Kit");
  const read = agentTools(mind, transport, "kit", "kit-token", "kit-act").find((tool) => tool.name === "moltnet_read");
  if (read === undefined) throw Error("moltnet_read missing");
  const page = await read.execute("read-1", { network: "local", target: "room:floor" });
  if (!page.details.messages?.some((message) => message.parts.some((part) => part.text === TEXT))) throw Error("Kit's read missed the message");
  if (settle("kit-act", [{ type: "set", variable: "printed", value: 1 }]).holding) throw Error("clock still held");
  const published = JSON.stringify({ frames, budget: budget.snapshot() });
  if (published.includes(options.key)) throw Error("key leaked into the record");
  const tools = mindProvenance().find((source) => source.name === "daimon-tools");
  return {
    ok: true,
    layers: {
      session: "PiBrowserSession",
      moltnet: "memoryTransport",
      harness: "createPiBrowserMind",
      tools: tools?.commit ? "createBrowserMoltnetTools" : "roomTools",
      model: options.live ? "streamSimple" : "fake-stream",
    },
    tick,
    frames,
    messages: sent.messages.length,
    provenance: mindProvenance(),
  };
}
