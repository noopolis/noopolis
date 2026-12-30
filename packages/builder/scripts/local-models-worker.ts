// The in-browser models worker: installs, downloads (without loading), checks and removes models for the Providers tab, and answers chat,
// decision and embedding turns from the page and from mind workers (through ports). Turns run one at a time per engine.
import { installLoadRetry } from "../src/worlds/contract/index.ts";
import type { LocalModel } from "../src/workbench/shared/index.ts";
import type { DecisionTool } from "./chat-decision.ts";
import { EngineUnavailable, fetchModel, installModel, isCached, removeModel, useModel, type TextMessage } from "./local-engines.ts";

installLoadRetry();

type Request =
  | ({ id: number; op: "install" | "fetch" | "remove" | "cached" } & LocalModel)
  | ({ id: number; op: "chat"; messages: TextMessage[]; maxTokens?: number; usage?: boolean } & LocalModel)
  | ({ id: number; op: "decide"; messages: TextMessage[]; tools: DecisionTool[]; maxTokens?: number } & LocalModel)
  | ({ id: number; op: "embed"; texts: string[] } & LocalModel)
  | { id: number; op: "connect" };

const model = (request: LocalModel): LocalModel => ({ engine: request.engine, model: request.model, kind: request.kind, dtype: request.dtype });
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const next = queue.then(work, work);
  queue = next.catch(() => undefined);
  return next;
};

async function handle(request: Exclude<Request, { op: "connect" }>, send: (message: object) => void): Promise<unknown> {
  switch (request.op) {
    case "install": return installModel(model(request), (progress) => send({ id: request.id, progress }));
    case "fetch": return fetchModel(model(request), (progress) => send({ id: request.id, progress }));
    case "cached": return isCached(model(request));
    case "remove": return removeModel(model(request));
    case "chat": return inTurn(async () => {
      const said = await (await useModel(model(request))).chat(request.messages, request.maxTokens ?? 256);
      return request.usage ? said : said.text;
    });
    case "decide": return inTurn(async () => (await useModel(model(request))).decide(request.messages, request.tools, request.maxTokens ?? 60));
    case "embed": return inTurn(async () => (await useModel(model(request))).embed(request.texts));
  }
}

function serve(port: { postMessage: (message: object) => void }) {
  return (event: MessageEvent<Request>): void => {
    const request = event.data;
    if (request.op === "connect") {
      const linked = event.ports[0];
      if (linked) { linked.onmessage = serve(linked); linked.start(); }
      return;
    }
    const send = (message: object): void => port.postMessage(message);
    void handle(request, send).then(
      (value) => send({ id: request.id, ok: true, value: value ?? null }),
      (error: unknown) => send({ id: request.id, ok: false, error: error instanceof Error ? error.message : String(error),
        ...(error instanceof EngineUnavailable && { unavailable: true }) }),
    );
  };
}

self.onmessage = serve(self);
