// The parts of the mind payload a society uses, typed once. Each comes from Daimon, Mneme or Moltnet unchanged.
import type { ProviderWait } from "./society-retry.ts";
export type BrowserEngine = "transformers" | "webllm";
/** What a mind run needs to reach one model. Keys travel only to the mind worker. */
export type RunModel =
  | { source: "test"; ref: string; provider: string; model: string }
  | { source: "hosted"; ref: string; provider: string; model: string; key: string }
  | { source: "endpoint"; ref: string; provider: string; model: string; baseUrl: string; key: string; headers?: Record<string, string> | undefined; historyWakes?: number | undefined; structuredActions?: { seed: string; temperature?: number }; providerWait?: ProviderWait | undefined }
  | { source: "browser"; ref: string; provider: string; model: string; engine: BrowserEngine; dtype?: string | undefined };
export interface ToolResult { content: { type: string; text?: string }[]; details: unknown }
export interface AgentTool { name: string; execute: (id: string, params: object) => Promise<ToolResult> }
export interface MoltnetMessage { from?: { id?: string }; parts: { text?: string }[]; created_at?: string }
export interface MoltnetTransport {
  roomMessages: (id: string, page: object, call: object) => Promise<{ messages: MoltnetMessage[] }>;
  send: (body: object, call: object) => Promise<unknown>;
}
export interface MemoryRuntime {
  prepareTurn: (request: object) => Promise<{ promptText: string }>;
}
/** Mneme's browser ledger: the same JSONL files a local run writes, by name. */
export interface MemoryLedger { readText: (name: string) => Promise<string> }
/** Text files by path: where Daimon keeps each agent's runtime home in the browser. */
export interface FileStore { list: (prefix: string) => Promise<string[]>; read: (path: string) => Promise<string | undefined> }
export interface RunFile { path: string; text: string }
export interface WakeResult { text: string }
/** One Daimon agent on the core turn loop, the loop local agents run. */
export interface AgentLoop { wake: (event: { id: string; kind: "manual" | "message" | "schedule"; text: string; from?: string }) => Promise<WakeResult> }
export interface MemoryBinding { bind: (input: object) => void; release: () => void }
export interface SessionEvent { type: string; message?: { role?: string; content?: unknown } }
export interface PiSession {
  prompt: (text: string) => Promise<void>;
  /** Pi's agent; assigning `state.tools` changes the tools the next turn offers. */
  agent: { state: { tools: AgentTool[] } };
  subscribe: (listener: (event: SessionEvent) => void) => () => void;
}
/** Pi's assistant message stream; `result` settles with the finished message (or the failed one). */
export interface EventStream { push: (event: unknown) => void; end: (message: unknown) => void; result?: () => Promise<unknown> }
export type StreamFn = (model: unknown, context: { systemPrompt?: string; messages?: { role: string; content: unknown }[]; tools?: { name: string; parameters?: unknown }[] }, options?: unknown) => EventStream;

export interface SocietyModule {
  Session: new (options: object) => PiSession;
  resolveBrowserModel: (selection: { provider: string; model: string }) => Promise<unknown>;
  memoryTransport: (options: object) => MoltnetTransport;
  createBrowserMoltnetTools: (options: object) => AgentTool[];
  memoryToolReceiptStore: () => unknown;
  browserHash: unknown;
  openBrowserMemory: (options: object) => { runtime: MemoryRuntime; ledger: MemoryLedger };
  piBrowserMind: (options: object) => object;
  startBrowserAgentLoop: (options: object) => AgentLoop;
  BrowserTurnRecorder: new (options: object) => object;
  browserRuntimeHomeFiles: (store: FileStore, root: string) => object;
  scrubbedRuntimeHomeFiles: (home: object, scrub: (text: string) => string) => object;
  runtimeHomeLedgerStorage: (store: FileStore, root: string) => object;
  indexedDbFileStore: (name: string) => FileStore;
  memoryFileStore: () => FileStore;
  exportBrowserFiles: (store: FileStore, root: string) => Promise<RunFile[]>;
  createMemoryAgentTools: (options: object) => AgentTool[];
  createMemoryToolBinding: (ref: object) => MemoryBinding;
  readMemoryContext: (event: object) => object;
  registerFauxProvider: () => { getModel: () => unknown };
  createAssistantMessageEventStream: () => EventStream;
  fauxAssistantMessage: (content: unknown) => unknown;
  streamSimple: StreamFn;
  Type: { Object: (properties: object, options?: object) => unknown; String: (options?: object) => unknown; Optional: (schema: unknown) => unknown };
  /** Daimon's world verb contract (daimon.world-verbs.v1): the eight verb tools over a world port, and its wake. */
  createWorldVerbSpecs: (input: { port: WorldVerbPort }) => WorldVerbSpec[];
  WORLD_VERB_SCHEMAS: Readonly<Record<WorldVerbName, { properties?: Record<string, object>; required?: string[] }>>;
  WORLD_VERBS_CONTRACT: string;
  formatWorldWake: (wake: WorldWake) => string;
  parseWorldWake: (text: string) => { opening: string; headings: Record<string, string> } | undefined;
}

export type WorldVerbName = "read" | "say" | "go" | "leave" | "wait" | "use" | "hand" | "take";
export interface WorldVerbPort { act: (call: { verb: WorldVerbName } & Record<string, string>) => Promise<{ text: string }> }
export interface WorldVerbSpec { name: WorldVerbName; label: string; description: string; execute: AgentTool["execute"] }
/** The wake's values; Daimon prints them under its fixed headings. */
export interface WorldWake { time: string; where: string; rules?: string[]; people?: string[]; things?: string[]; holding?: string[]; reach?: string[]; news?: string[]; exits?: string[] }

const need = (raw: Record<string, unknown>, name: string): unknown => {
  if (raw[name] === undefined) throw Error("The mind payload has no " + name + ". Rebuild it with scripts/build-mind-payload.ts.");
  return raw[name];
};

export function societyModule(raw: Record<string, unknown>): SocietyModule {
  return {
    Session: need(raw, "SessionPiBrowserSession") as SocietyModule["Session"],
    resolveBrowserModel: need(raw, "resolveBrowserModel") as SocietyModule["resolveBrowserModel"],
    memoryTransport: need(raw, "memoryTransport") as SocietyModule["memoryTransport"],
    createBrowserMoltnetTools: need(raw, "createBrowserMoltnetTools") as SocietyModule["createBrowserMoltnetTools"],
    memoryToolReceiptStore: need(raw, "memoryToolReceiptStore") as SocietyModule["memoryToolReceiptStore"],
    browserHash: need(raw, "browserHash"),
    openBrowserMemory: need(raw, "openBrowserMemory") as SocietyModule["openBrowserMemory"],
    piBrowserMind: need(raw, "piBrowserMind") as SocietyModule["piBrowserMind"],
    startBrowserAgentLoop: need(raw, "startBrowserAgentLoop") as SocietyModule["startBrowserAgentLoop"],
    BrowserTurnRecorder: need(raw, "BrowserTurnRecorder") as SocietyModule["BrowserTurnRecorder"],
    browserRuntimeHomeFiles: need(raw, "browserRuntimeHomeFiles") as SocietyModule["browserRuntimeHomeFiles"],
    scrubbedRuntimeHomeFiles: need(raw, "scrubbedRuntimeHomeFiles") as SocietyModule["scrubbedRuntimeHomeFiles"],
    runtimeHomeLedgerStorage: need(raw, "runtimeHomeLedgerStorage") as SocietyModule["runtimeHomeLedgerStorage"],
    indexedDbFileStore: need(raw, "indexedDbFileStore") as SocietyModule["indexedDbFileStore"],
    memoryFileStore: need(raw, "memoryFileStore") as SocietyModule["memoryFileStore"],
    exportBrowserFiles: need(raw, "exportBrowserFiles") as SocietyModule["exportBrowserFiles"],
    createMemoryAgentTools: need(raw, "createMemoryAgentTools") as SocietyModule["createMemoryAgentTools"],
    createMemoryToolBinding: need(raw, "createMemoryToolBinding") as SocietyModule["createMemoryToolBinding"],
    readMemoryContext: need(raw, "readMemoryContext") as SocietyModule["readMemoryContext"],
    registerFauxProvider: need(raw, "registerFauxProvider") as SocietyModule["registerFauxProvider"],
    createAssistantMessageEventStream: need(raw, "createAssistantMessageEventStream") as SocietyModule["createAssistantMessageEventStream"],
    fauxAssistantMessage: need(raw, "fauxAssistantMessage") as SocietyModule["fauxAssistantMessage"],
    streamSimple: need(raw, "streamSimple") as StreamFn,
    Type: need(raw, "Type") as SocietyModule["Type"],
    createWorldVerbSpecs: need(raw, "createWorldVerbSpecs") as SocietyModule["createWorldVerbSpecs"],
    WORLD_VERB_SCHEMAS: need(raw, "WORLD_VERB_SCHEMAS") as SocietyModule["WORLD_VERB_SCHEMAS"],
    WORLD_VERBS_CONTRACT: need(raw, "WORLD_VERBS_CONTRACT") as string,
    formatWorldWake: need(raw, "formatWorldWake") as SocietyModule["formatWorldWake"],
    parseWorldWake: need(raw, "parseWorldWake") as SocietyModule["parseWorldWake"],
  };
}

/** The text of a finished assistant message, from a session event. */
export function assistantText(event: SessionEvent): string | null {
  if (event.type !== "message_end" || event.message?.role !== "assistant") return null;
  const content = event.message.content;
  if (!Array.isArray(content)) return null;
  const text = content.map((part: { type?: string; text?: string }) => (part.type === "text" ? part.text ?? "" : "")).join("").trim();
  return text || null;
}

/** The last user text a model was shown, for the fake stream. */
export function lastUserText(context: { messages?: { role: string; content: unknown }[] }): string {
  const last = [...(context.messages ?? [])].reverse().find((message) => message.role === "user");
  if (!last) return "";
  if (typeof last.content === "string") return last.content;
  if (!Array.isArray(last.content)) return "";
  return last.content.map((part: { text?: string }) => part.text ?? "").join("");
}

export async function promptFor(session: PiSession, text: string): Promise<string> {
  let reply = "";
  const stop = session.subscribe((event) => { const said = assistantText(event); if (said) reply = said; });
  try { await session.prompt(text); } finally { stop(); }
  return reply;
}
