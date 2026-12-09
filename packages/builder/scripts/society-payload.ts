// The parts of the mind payload a society uses, typed once. Each comes from Daimon, Mneme or Moltnet unchanged.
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
export interface MemoryBinding { bind: (input: object) => void; release: () => void }
export interface SessionEvent { type: string; message?: { role?: string; content?: unknown } }
export interface PiSession {
  prompt: (text: string) => Promise<void>;
  /** Pi's agent; assigning `state.tools` changes the tools the next turn offers. */
  agent: { state: { tools: AgentTool[] } };
  subscribe: (listener: (event: SessionEvent) => void) => () => void;
}
export interface EventStream { push: (event: unknown) => void; end: (message: unknown) => void }
export type StreamFn = (model: unknown, context: { messages?: { role: string; content: unknown }[]; tools?: { name: string; parameters?: unknown }[] }, options?: unknown) => EventStream;

export interface SocietyModule {
  Session: new (options: object) => PiSession;
  resolveBrowserModel: (selection: { provider: string; model: string }) => Promise<unknown>;
  memoryTransport: (options: object) => MoltnetTransport;
  createBrowserMoltnetTools: (options: object) => AgentTool[];
  memoryToolReceiptStore: () => unknown;
  browserHash: unknown;
  openBrowserMemory: (options: object) => { runtime: MemoryRuntime };
  createMemoryAgentTools: (options: object) => AgentTool[];
  createMemoryToolBinding: (ref: object) => MemoryBinding;
  readMemoryContext: (event: object) => object;
  registerFauxProvider: () => { getModel: () => unknown };
  createAssistantMessageEventStream: () => EventStream;
  fauxAssistantMessage: (content: unknown) => unknown;
  streamSimple: StreamFn;
  Type: { Object: (properties: object) => unknown; String: (options?: object) => unknown };
}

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
    createMemoryAgentTools: need(raw, "createMemoryAgentTools") as SocietyModule["createMemoryAgentTools"],
    createMemoryToolBinding: need(raw, "createMemoryToolBinding") as SocietyModule["createMemoryToolBinding"],
    readMemoryContext: need(raw, "readMemoryContext") as SocietyModule["readMemoryContext"],
    registerFauxProvider: need(raw, "registerFauxProvider") as SocietyModule["registerFauxProvider"],
    createAssistantMessageEventStream: need(raw, "createAssistantMessageEventStream") as SocietyModule["createAssistantMessageEventStream"],
    fauxAssistantMessage: need(raw, "fauxAssistantMessage") as SocietyModule["fauxAssistantMessage"],
    streamSimple: need(raw, "streamSimple") as StreamFn,
    Type: need(raw, "Type") as SocietyModule["Type"],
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
