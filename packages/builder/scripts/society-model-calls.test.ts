// Each model call lands once in the world record as a `model` entry, finished or failed, with what was asked of it.
import { describe, expect, it } from "vitest";
import { modelCallFields, modelCalls } from "./society-model-calls.ts";
import type { EventStream, StreamFn } from "./society-payload.ts";

const run = { source: "endpoint", ref: "e", provider: "ollama", model: "qwen3", baseUrl: "http://x", key: "" } as const;
const context = {
  systemPrompt: "You are Ada.",
  messages: [
    { role: "user", content: "earlier wake" }, { role: "assistant", content: [{ type: "text", text: "ok" }] },
    { role: "user", content: "It is 08:00. You are at the cafe." },
    { role: "assistant", content: [{ type: "toolCall", id: "c1", name: "say", arguments: { text: "hi" } }] },
    { role: "toolResult", toolCallId: "c1", content: [{ type: "text", text: "You say hi." }] },
  ],
  tools: [{ name: "say" }, { name: "go" }],
};
const stream = (settle: Promise<unknown>): StreamFn => () => ({ push: () => undefined, end: () => undefined, result: () => settle }) satisfies EventStream;

describe("model calls", () => {
  it("records the current wake, reply, tool calls, tokens, latency and both ticks", async () => {
    const log: { kind: string; fields: Record<string, unknown> }[] = [];
    let tick = 4, clock = 100;
    const watch = modelCalls((kind, fields) => log.push({ kind, fields }), () => tick, () => clock);
    let finish: (value: unknown) => void = () => undefined;
    const done = new Promise((resolve) => { finish = resolve; });
    watch(stream(done), { purpose: "body", agent: "ada" }, run)({}, context);
    tick = 6;
    clock = 350;
    finish({ content: [{ type: "text", text: "Going." }, { type: "toolCall", name: "go", arguments: { to: "bank" } }], usage: { input: 120, output: 8, totalTokens: 128 }, stopReason: "toolUse" });
    await done;
    await Promise.resolve();
    expect(log).toHaveLength(1);
    expect(log[0]?.kind).toBe("model");
    expect(log[0]?.fields).toMatchObject({
      call: "model-1", agent: "ada", purpose: "body", source: "endpoint", provider: "ollama", model: "qwen3", asked: 4, ms: 250,
      tokens: { input: 120, output: 8, total: 128 }, stop: "toolUse", system: "You are Ada.", earlier: 2, tools: ["say", "go"],
      reply: "Going.", calls: [{ name: "go", arguments: { to: "bank" } }],
    });
    expect((log[0]?.fields["messages"] as { role: string }[]).map((message) => message.role)).toEqual(["user", "assistant", "tool"]);
  });

  it("pins the body round at dispatch, before the stream resolves", async () => {
    const log: Record<string, unknown>[] = [];
    let round = 3;
    const watch = modelCalls((_, fields) => log.push(fields), () => 1);
    const reply = Promise.resolve({ content: [], stopReason: "stop" });
    const send = watch(stream(reply), { purpose: "body", agent: "ada" }, run, () => round);
    send({}, { messages: [] });
    round++;
    await reply;
    await Promise.resolve();
    expect(log[0]).toMatchObject({ purpose: "body", round: 3 });
  });

  it("records a failed call with its error and no tokens", async () => {
    const log: Record<string, unknown>[] = [];
    const watch = modelCalls((_, fields) => log.push(fields), () => 1, () => 0);
    const failed = Promise.resolve({ content: [], stopReason: "error", errorMessage: "The endpoint answered 500", usage: { input: 0, output: 0 } });
    watch(stream(failed), { purpose: "council", agent: "ada", part: "Shadow" }, run)({}, { systemPrompt: "s", messages: [{ role: "user", content: "p" }] });
    await failed;
    await Promise.resolve();
    expect(log[0]).toMatchObject({ purpose: "council", part: "Shadow", stop: "error", error: "The endpoint answered 500" });
    expect(log[0]).not.toHaveProperty("tokens");
  });

  it("records a stream that throws before it starts, and throws on", () => {
    const log: Record<string, unknown>[] = [];
    const watch = modelCalls((_, fields) => log.push(fields), () => 2);
    const broken: StreamFn = () => { throw Error("no provider"); };
    expect(() => watch(broken, { purpose: "narrator", agent: "bo" }, run)({}, {})).toThrow("no provider");
    expect(log[0]).toMatchObject({ purpose: "narrator", error: "no provider", stop: "error", asked: 2 });
  });

  it("reads a reply given as plain text", () => {
    const fields = modelCallFields({ purpose: "talk", agent: "ada" }, run, { messages: [{ role: "user", content: "x" }] }, { content: "Hello there" }, "model-9", 0, 1.4);
    expect(fields).toMatchObject({ reply: "Hello there", calls: [], ms: 1, earlier: 0, stop: "stop" });
  });
});
