// Where a society session's model turns go. Hosted providers go through Daimon's own catalog and transports;
// OpenAI-compatible endpoints and browser models go through the chat adapter; the test model is the fake stream.
import type { RunModel } from "../src/workbench/shared/index.ts";
import type { AgentMindSpec, MindPlace } from "./society-bodies.ts";
import { chatStream, parseToolCalls, textOnly, toolRounds, TOOL_ROUNDS, type ChatReply, type Complete } from "./chat-adapter.ts";
import { fakeStream } from "./society-fake.ts";
import type { SocietyModule, StreamFn } from "./society-payload.ts";

export interface ModelSource { model: unknown; key: string; stream: (spec: AgentMindSpec | null) => StreamFn | undefined }
export type LocalAsk = (request: object) => Promise<unknown>;

/** Asks the browser models worker through a port, one answer per request id. */
export function portAsk(port: MessagePort): LocalAsk {
  let asked = 0;
  const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  port.onmessage = (event: MessageEvent<{ id: number; ok?: boolean; value?: unknown; error?: string; progress?: unknown }>) => {
    const reply = event.data;
    if (reply.progress) return;
    const pending = waiting.get(reply.id);
    waiting.delete(reply.id);
    if (reply.ok) pending?.resolve(reply.value);
    else pending?.reject(Error(reply.error ?? "The browser model failed."));
  };
  port.start();
  return (request) => {
    asked += 1;
    const id = asked;
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      port.postMessage({ ...request, id });
    });
  };
}

/** One OpenAI-compatible chat call, tools sent natively; a reply that writes <tool_call> blocks is read too. */
export function endpointComplete(baseUrl: string, key: string, model: string, send: typeof fetch = fetch): Complete {
  let turn = 0;
  return async (request, signal) => {
    turn += 1;
    const tools = toolRounds(request.messages) < TOOL_ROUNDS ? request.tools : [];
    const response = await send(baseUrl.replace(/\/+$/, "") + "/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", ...(key && { authorization: "Bearer " + key }) },
      body: JSON.stringify({ model, messages: request.messages, ...(tools.length && { tools }), stream: false }),
      ...(signal && { signal }),
    });
    if (!response.ok) throw Error("The endpoint answered " + response.status + ": " + (await response.text()).slice(0, 200));
    const body = await response.json() as { choices?: { message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[] };
    const message = body.choices?.[0]?.message;
    const calls = (message?.tool_calls ?? []).flatMap((call, index) => {
      try {
        const args: unknown = JSON.parse(call.function?.arguments || "{}");
        return call.function?.name && args && typeof args === "object" ? [{ id: call.id || "call-" + turn + "-" + index, name: call.function.name, arguments: args as Record<string, unknown> }] : [];
      } catch { return []; }
    });
    const text = message?.content ?? "";
    return calls.length ? { text, calls } : parseToolCalls(text, tools.map((tool) => tool.function.name), turn);
  };
}

/** One chat turn on a browser model: the tools go in the system prompt, calls come back as <tool_call> blocks. */
export function localComplete(ask: LocalAsk, run: Extract<RunModel, { source: "browser" }>): Complete {
  let turn = 0;
  return async (request): Promise<ChatReply> => {
    turn += 1;
    const offered = toolRounds(request.messages) < TOOL_ROUNDS ? request.tools.map((tool) => tool.function.name) : [];
    const text = await ask({ op: "chat", engine: run.engine, model: run.model, kind: "chat", dtype: run.dtype, messages: textOnly(request), maxTokens: 160 });
    return parseToolCalls(typeof text === "string" ? text : "", offered, turn);
  };
}

const endpointModel = (run: { provider: string; model: string; baseUrl?: string }) => ({
  id: run.model, name: run.model, api: "openai-completions", provider: run.provider, baseUrl: run.baseUrl ?? "", reasoning: false,
  input: ["text"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 32768, maxTokens: 1024,
});

/** The Pi model, key and stream function for one configured model. */
export async function modelSource(mind: SocietyModule, run: RunModel, world: { agents: readonly AgentMindSpec[]; places: readonly MindPlace[] }, local: LocalAsk | null): Promise<ModelSource> {
  switch (run.source) {
    case "test":
      return { model: mind.registerFauxProvider().getModel(), key: "", stream: (spec) => fakeStream(mind, spec, world.agents, world.places) };
    case "hosted":
      return { model: await mind.resolveBrowserModel({ provider: run.provider, model: run.model }), key: run.key, stream: () => mind.streamSimple };
    case "endpoint":
      return {
        model: endpointModel(run), key: run.key,
        stream: () => chatStream(mind, { api: "openai-completions", provider: run.provider, model: run.model }, endpointComplete(run.baseUrl, run.key, run.model)),
      };
    case "browser": {
      if (!local) throw Error("Browser models need the models worker; start the run from the page.");
      return {
        model: endpointModel(run), key: "",
        stream: () => chatStream(mind, { api: "browser", provider: run.provider, model: run.model }, localComplete(local, run)),
      };
    }
  }
}
