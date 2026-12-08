// Real Spawnfile, Pi browser session, harness, Moltnet and tools. Only the model stream is fake.
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const daimonSession = process.env.DAIMON_SESSION ?? "/Users/apresmoi/Documents/noopolis-org/daimon/.worktrees/pi-browser-session";
const daimonHarness = process.env.DAIMON_HARNESS ?? "/Users/apresmoi/Documents/noopolis-org/daimon/.worktrees/browser-harness";
const daimonTools = process.env.DAIMON_TOOLS ?? "/Users/apresmoi/Documents/noopolis-org/daimon/.worktrees/browser-tools";
const moltnet = process.env.MOLTNET_BROWSER ?? "/Users/apresmoi/Documents/noopolis-org/moltnet/browser/src/index.ts";
const spawnfile = process.env.SPAWNFILE_SRC ?? "/Users/apresmoi/.t3/worktrees/spawnfile-mind";

const load = (file: string): Promise<Record<string, unknown>> => import(pathToFileURL(file).href);

const TEXT = "Please print the evening edition.";

const main = async (): Promise<void> => {
  const pi = await load(`${daimonSession}/src/pi/browser/PiBrowserSession.ts`);
  const harness = await load(`${daimonHarness}/src/pi/browser/piBrowserMind.ts`);
  const budgetMod = await load(`${daimonHarness}/src/browser/runBudget.ts`);
  const toolsMod = await load(`${daimonTools}/src/browser/moltnetTools.ts`);
  const receiptsMod = await load(`${daimonTools}/src/browser/toolReceipts.ts`);
  const hashMod = await load(`${daimonHarness}/src/browser/sha256.ts`);
  const molt = await load(moltnet);
  const orgMod = await load(`${spawnfile}/src/browser/index.ts`);
  const helper = await load(`${spawnfile}/src/browser/pilot.test-helper.ts`);
  const faux = await load("/Users/apresmoi/Documents/noopolis-org/daimon/.worktrees/pi-browser-session/node_modules/@earendil-works/pi-ai/dist/base.js") as {
    registerFauxProvider: () => { getModel: () => unknown };
    createAssistantMessageEventStream: () => { push: (event: unknown) => void; end: (message: unknown) => void };
    fauxAssistantMessage: (content: unknown) => unknown;
    StreamFn?: unknown;
  };
  const PiBrowserSession = pi.PiBrowserSession as new (options: object) => { agent: { state: { tools: unknown[] } }; prompt: (text: string) => Promise<void> };
  const createPiBrowserMind = harness.createPiBrowserMind as (selection: object, options: object) => (input: object) => Promise<{ session: { inner?: { agent: { state: { tools: unknown[] } } }; prompt: (text: string) => Promise<void> } }>;
  const RunBudget = budgetMod.RunBudget as new (limits?: object) => { beginTurn: () => void; snapshot: () => unknown };
  const createBrowserMoltnetTools = toolsMod.createBrowserMoltnetTools as (options: object) => { name: string; label: string; description: string; parameters: unknown; execute: (id: string, params: unknown) => Promise<unknown> }[];
  const memoryToolReceiptStore = receiptsMod.memoryToolReceiptStore as () => unknown;
  const memoryTransport = molt.memoryTransport as (options: object) => { roomMessages: (id: string, page: object, call: object) => Promise<{ messages: { parts: { text?: string }[] }[] }> };
  const createBrowserOrganization = orgMod.createBrowserOrganization as (files: object, options: object) => { step: (tick: number) => { actions: unknown[]; messages: unknown[]; wakes: { decision_id: string }[] }; resolve: (id: string, actions: unknown[], tick: number) => { actions: unknown[]; messages: unknown[] } };
  const pilotFiles = helper.pilotFiles as (decisions: unknown[]) => Record<string, string>;
  const hash = (hashMod.browserHash as { sha256Hex: (text: string) => string } | undefined) ?? { sha256Hex: (text: string) => createHash("sha256").update(text).digest("hex") };

  const transport = memoryTransport({
    networkId: "local",
    tokens: [
      { value: "mara-token", scopes: ["write"], agents: ["mara"] },
      { value: "kit-token", scopes: ["observe", "write"], agents: ["kit"] },
    ],
    rooms: [{ id: "floor", name: "floor", members: ["mara", "kit"], visibility: "public", write_policy: "members" }],
  });
  const scope = [{ id: "local", rooms: ["floor"], dms: false }];
  const agentTools = (agentId: string, token: string, wakeId: string) => createBrowserMoltnetTools({
    agentId, engineKind: "pi-browser", hash, receipts: memoryToolReceiptStore(),
    wakeContext: { current: wakeId },
    moltnet: { transport, token, networks: scope },
  }).map((spec) => ({
    name: spec.name, label: spec.label, description: spec.description, parameters: spec.parameters,
    execute: (id: string, params: unknown) => spec.execute(id, params),
  }));

  const organization = createBrowserOrganization(pilotFiles([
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
    frames.push(result.actions); tick += 1; return { holding: false as const, tick };
  };
  const settle = (id: string, actions: unknown[]) => {
    if (!held) throw Error("no wake");
    const answered = organization.resolve(id, actions, tick);
    held = { actions: [...held.actions, ...answered.actions], messages: [...held.messages, ...answered.messages], wakes: held.wakes.filter((wake) => wake.decision_id !== id) };
    if (held.wakes.length > 0) return { holding: true as const };
    frames.push(held.actions); held = null; tick += 1; return { holding: false as const };
  };

  const first = step();
  if (!first.holding || first.tick !== 0) throw Error("clock moved before the mind answered");
  const budget = new RunBudget({ maxTurns: 4 });
  budget.beginTurn();
  let modelTurn = 0;
  const streamFn = () => {
    modelTurn += 1;
    const stream = faux.createAssistantMessageEventStream();
    const message = faux.fauxAssistantMessage(modelTurn === 1
      ? [{ type: "toolCall", id: "call-send", name: "moltnet_send", arguments: { network: "local", target: "room:floor", text: TEXT } }]
      : [{ type: "text", text: "sent" }]);
    queueMicrotask(() => { stream.push({ type: "start", partial: message }); stream.push({ type: "done", reason: "stop", message }); stream.end(message); });
    return stream;
  };
  const opened = await createPiBrowserMind({ provider: "faux", model: "faux-1" }, {
    streamFn, resolveModel: async () => faux.registerFauxProvider().getModel(),
  })({ apiKey: () => "sk-test-secret-do-not-log", budget, instructions: "You are Mara." });
  if (opened.session.inner?.constructor.name !== "PiBrowserSession") throw Error("harness did not open a PiBrowserSession");
  const model = faux.registerFauxProvider().getModel();
  const session = new PiBrowserSession({
    getApiKey: () => "sk-test-secret-do-not-log",
    model, streamFn, systemPrompt: "You are Mara.",
    tools: agentTools("mara", "mara-token", "mara-speak"),
  });
  await session.prompt("Wake.");
  const sent = await transport.roomMessages("floor", { limit: 10 }, { token: "kit-token" });
  if (!sent.messages.some((message) => message.parts.some((part) => part.text === TEXT))) throw Error("Moltnet did not deliver Mara's message");
  settle("mara-speak", [{ type: "say", network: "local", room: "floor", text: TEXT }]);
  const second = step();
  if (!second.holding || tick !== 1) throw Error("barrier did not hold for Kit");
  const read = agentTools("kit", "kit-token", "kit-act").find((tool) => tool.name === "moltnet_read");
  if (read === undefined) throw Error("moltnet_read missing");
  const page = await read.execute("read-1", { network: "local", target: "room:floor" }) as { details: { messages: { parts: { text?: string }[] }[] } };
  if (!page.details.messages.some((message) => message.parts.some((part) => part.text === TEXT))) throw Error("Kit's moltnet_read missed the message");
  if (settle("kit-act", [{ type: "set", variable: "printed", value: 1 }]).holding) throw Error("clock still held");
  const published = JSON.stringify({ frames, budget: budget.snapshot() });
  if (published.includes("sk-test-secret")) throw Error("key leaked into the record");
  process.stdout.write(JSON.stringify({ ok: true, layers: { session: "PiBrowserSession", moltnet: "memoryTransport", harness: "createPiBrowserMind", tools: "createBrowserMoltnetTools", model: "fake-stream" }, tick, frames, messages: sent.messages.length }) + "\n");
};

main().catch((error: unknown) => {
  process.stderr.write(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
