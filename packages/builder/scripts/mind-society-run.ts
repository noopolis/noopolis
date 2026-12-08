// One society on the bundled session, harness, Moltnet and Spawnfile. The model stream is fake unless live.
import { createMindClock, type MindDecision, type MindOrganization } from "../src/simulation/live/index.ts";
import { loadMindModule, mindProvenance, type MindModule } from "./mind-payload.ts";

const TEXT = "Please print the evening edition.";

export interface MindSocietyReport {
  ok: true;
  layers: Record<string, string>;
  tick: number;
  frames: unknown[][];
  decisions: MindDecision[];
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

const agentTools = (mind: MindModule, transport: object, agentId: string, token: string, wake: string) => mind.createBrowserMoltnetTools({
  agentId,
  engineKind: "pi",
  hash: mind.browserHash,
  receipts: mind.memoryToolReceiptStore(),
  wakeContext: { current: wake },
  moltnet: { transport, token, networks: [{ id: "local", rooms: ["floor"], dms: false }] },
});

/** The sim clock runs on while Mara thinks, unless `wait` asks it to hold. */
export async function runMindSociety(options: { live: boolean; key: string; wait?: boolean; provider?: string; model?: string }): Promise<MindSocietyReport> {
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
  ]), { seed: "evening" }) as MindOrganization;
  const frames: unknown[][] = [];
  const clock = createMindClock(organization, { step: (actions) => frames.push(actions) }, { wait: options.wait === true });
  const first = clock.step();
  if (first.open[0]?.decision_id !== "mara-speak" || first.holding !== (options.wait === true)) throw Error("Mara was not asked on tick 0");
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
  const answer = session.prompt("Wake.");
  // The model has not answered yet; the clock does not wait for it.
  clock.step();
  clock.step();
  await answer;
  const sent = await transport.roomMessages("floor", { limit: 10 }, { token: "kit-token" });
  if (!sent.messages.some((message) => message.parts.some((part) => part.text === TEXT))) throw Error("Moltnet did not deliver Mara's message");
  clock.settle("mara-speak", [{ type: "say", network: "local", room: "floor", text: TEXT }]);
  clock.step();
  const second = clock.step();
  if (second.open[0]?.decision_id !== "kit-act") throw Error("Kit was not asked after Mara spoke");
  const read = agentTools(mind, transport, "kit", "kit-token", "kit-act").find((tool) => tool.name === "moltnet_read");
  if (read === undefined) throw Error("moltnet_read missing");
  const page = await read.execute("read-1", { network: "local", target: "room:floor" });
  if (!page.details.messages?.some((message) => message.parts.some((part) => part.text === TEXT))) throw Error("Kit's read missed the message");
  if (clock.settle("kit-act", [{ type: "set", variable: "printed", value: 1 }]).holding) throw Error("clock still held");
  if (!options.wait) clock.step();
  const published = JSON.stringify({ frames, budget: budget.snapshot() });
  if (published.includes(options.key)) throw Error("key leaked into the record");
  return {
    ok: true,
    layers: {
      session: "PiBrowserSession",
      moltnet: "memoryTransport",
      harness: "createPiBrowserMind",
      tools: "createBrowserMoltnetTools",
      model: options.live ? "streamSimple" : "fake-stream",
    },
    tick: clock.tick,
    frames,
    decisions: clock.decisions(),
    messages: sent.messages.length,
    provenance: mindProvenance(),
  };
}
