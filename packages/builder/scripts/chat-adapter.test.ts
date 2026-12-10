import { describe, expect, it } from "vitest";
import { chatRequest, chatStream, parseToolCalls, textOnly, TOOL_ROUNDS, type ChatMessage, type ChatRequest } from "./chat-adapter.ts";
import { loadMindModule } from "./mind-payload.ts";
import { societyModule, type AgentTool } from "./society-payload.ts";
import { endpointComplete, localComplete } from "./society-models.ts";

const goTool = { type: "function" as const, function: { name: "world_go", description: "Walk somewhere.", parameters: { type: "object" } } };
const placeTool = { type: "function" as const, function: { ...goTool.function, parameters: { type: "object", properties: { place: { type: "string", enum: ["park", "east-market"] } }, required: ["place"] } } };
const browserRun = { source: "browser" as const, ref: "transformers-js/q", provider: "transformers-js", model: "q", engine: "transformers" as const, dtype: "q4" };

describe("chat adapter", () => {
  it("turns Pi's context into OpenAI chat messages and tools", () => {
    const request = chatRequest({
      systemPrompt: "You are Ada.",
      messages: [
        { role: "user", content: [{ type: "text", text: "Wake." }] },
        { role: "assistant", content: [{ type: "text", text: "Going." }, { type: "toolCall", id: "c1", name: "world_go", arguments: { place: "park" } }] },
        { role: "toolResult", toolCallId: "c1", content: [{ type: "text", text: "On the way" }] },
      ],
      tools: [{ name: "world_go", description: "Walk somewhere.", parameters: { type: "object" } }],
    });
    expect(request.messages).toEqual([
      { role: "system", content: "You are Ada." },
      { role: "user", content: "Wake." },
      { role: "assistant", content: "Going.", tool_calls: [{ id: "c1", type: "function", function: { name: "world_go", arguments: "{\"place\":\"park\"}" } }] },
      { role: "tool", content: "On the way", tool_call_id: "c1" },
    ]);
    expect(request.tools).toEqual([goTool]);
  });

  it("gives text-only models one system prompt, earlier actions as decision JSON and results as user text", () => {
    const rounds = [
      { role: "assistant" as const, content: "", tool_calls: [{ id: "c1", type: "function" as const, function: { name: "world_go", arguments: "{\"place\":\"park\"}" } }] },
      { role: "tool" as const, content: "ok", tool_call_id: "c1" },
    ];
    const text = textOnly({ messages: [{ role: "system", content: "You are Ada." }, { role: "user", content: "Wake." }, ...rounds], tools: [goTool] }, "\n\n# Actions");
    expect(text).toEqual([
      { role: "system", content: "You are Ada.\n\n# Actions" },
      { role: "user", content: "Wake." },
      { role: "assistant", content: "{\"name\":\"world_go\",\"arguments\":{\"place\":\"park\"}}" },
      { role: "user", content: "Result: ok" },
    ]);
  });

  it("sends a small model only the current wake, however long the session has run", () => {
    const earlier = [
      { role: "user" as const, content: "It is 07:30. What do you do next?" },
      { role: "assistant" as const, content: "", tool_calls: [{ id: "c1", type: "function" as const, function: { name: "world_go", arguments: "{\"place\":\"park\"}" } }] },
      { role: "tool" as const, content: "On the way", tool_call_id: "c1" },
      { role: "assistant" as const, content: "Off to the park." },
    ];
    const wakes = Array.from({ length: 40 }, () => earlier).flat();
    const text = textOnly({ messages: [{ role: "system", content: "You are Ada." }, ...wakes, { role: "user", content: "It is 09:00. What do you do next?" }], tools: [goTool] });
    expect(text).toEqual([{ role: "system", content: "You are Ada." }, { role: "user", content: "It is 09:00. What do you do next?" }]);
  });

  it("reads <tool_call> blocks and bare JSON calls, and only for offered tools", () => {
    expect(parseToolCalls("Sure.\n<tool_call>\n{\"name\": \"world_go\", \"arguments\": {\"place\": \"east-market\"}}\n</tool_call>", ["world_go"], 1))
      .toEqual({ text: "Sure.", calls: [{ id: "call-1-0", name: "world_go", arguments: { place: "east-market" } }] });
    expect(parseToolCalls("{\"name\": \"world_go\", \"arguments\": {\"place\": \"park\"}}", ["world_go"]).calls).toHaveLength(1);
    expect(parseToolCalls("<tool_call>{\"name\": \"rm_rf\", \"arguments\": {}}</tool_call>", ["world_go"]).calls).toEqual([]);
    expect(parseToolCalls("<tool_call>{\"name\": \"world_go\"", ["world_go"]).calls).toEqual([]);
    expect(parseToolCalls("I stay home.", ["world_go"])).toEqual({ text: "I stay home.", calls: [] });
  });

  it("sends tools natively to an OpenAI-compatible endpoint and reads its tool calls", async () => {
    const sent: { url: string; body: { model: string; tools?: unknown[] }; auth: string | null }[] = [];
    const send = (async (url: string | URL | Request, init?: RequestInit) => {
      sent.push({ url: String(url), body: JSON.parse(String(init?.body)) as { model: string; tools?: unknown[] }, auth: new Headers(init?.headers).get("authorization") });
      return Response.json({ choices: [{ message: { content: null, tool_calls: [{ id: "x1", function: { name: "world_go", arguments: "{\"place\":\"park\"}" } }] } }] });
    }) as typeof fetch;
    const reply = await endpointComplete("http://localhost:11434/v1/", "", "llama3.2", send)({ messages: [{ role: "user", content: "Wake." }], tools: [goTool] });
    expect(reply).toEqual({ text: "", calls: [{ id: "x1", name: "world_go", arguments: { place: "park" } }] });
    expect(sent[0]).toMatchObject({ url: "http://localhost:11434/v1/chat/completions", body: { model: "llama3.2", tools: [goTool] }, auth: null });
    const seen: unknown[] = [];
    const hooks = {
      payload: async (body: object) => { seen.push(body); return { ...body, temperature: 0 }; },
      response: async (status: number) => { seen.push(status); },
    };
    await endpointComplete("http://localhost:11434/v1", "", "llama3.2", send)({ messages: [{ role: "user", content: "Wake." }], tools: [] }, undefined, hooks);
    expect(seen).toEqual([{ model: "llama3.2", messages: [{ role: "user", content: "Wake." }], stream: false }, 200]);
    expect(sent[1]?.body).toMatchObject({ temperature: 0 });
    const failing = (async () => new Response("nope", { status: 500 })) as typeof fetch;
    await expect(endpointComplete("http://x/v1", "k", "m", failing)({ messages: [], tools: [] })).rejects.toThrow("The endpoint answered 500");
  });

  it("sends an endpoint only the current wake, so a long session never outgrows a local model's context", async () => {
    const bodies: { messages: ChatMessage[] }[] = [];
    const send = (async (_url: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as { messages: ChatMessage[] });
      return Response.json({ choices: [{ message: { content: "ok" } }] });
    }) as typeof fetch;
    const earlier: ChatMessage[] = Array.from({ length: 50 }, (_, i) => [
      { role: "user" as const, content: "Wake " + i + ". " + "x".repeat(400) },
      { role: "assistant" as const, content: "Stayed." },
    ]).flat();
    const now: ChatMessage[] = [{ role: "user", content: "Wake now." },
      { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "world_go", arguments: "{}" } }] },
      { role: "tool", content: "ok", tool_call_id: "c1" }];
    await endpointComplete("http://x/v1", "", "m", send)({ messages: [{ role: "system", content: "You are Ada." }, ...earlier, ...now], tools: [goTool] });
    expect(bodies[0]?.messages).toEqual([{ role: "system", content: "You are Ada." }, ...now]);
  });

  it("drops a <tool_call> block an endpoint writes on its closing turn, when no tool can run", async () => {
    const send = (async () => Response.json({ choices: [{ message: { content: "Done here.\n<tool_call>\n{\"name\": \"world_go\", \"arguments\": {\"place\": \"park\"}}\n</tool_call>" } }] })) as typeof fetch;
    const rounds = Array.from({ length: TOOL_ROUNDS }, (_, i) => [
      { role: "assistant" as const, content: "", tool_calls: [{ id: "c" + i, type: "function" as const, function: { name: "world_go", arguments: "{}" } }] },
      { role: "tool" as const, content: "ok", tool_call_id: "c" + i },
    ]).flat();
    const reply = await endpointComplete("http://x/v1", "", "m", send)({ messages: [{ role: "user", content: "Wake." }, ...rounds], tools: [goTool] });
    expect(reply).toEqual({ text: "Done here.", calls: [] });
  });

  it("asks a browser model for one decision while tools are offered, then for its closing line", async () => {
    const asked: { op?: string; tools?: { name: string }[] }[] = [];
    const complete = localComplete(async (request) => {
      asked.push(request);
      return "op" in request && request.op === "decide" ? { name: "world_go", arguments: { place: "park" } } : " Off to the park. ";
    }, browserRun);
    const wake = [{ role: "system" as const, content: "You are Ada." }, { role: "user" as const, content: "Wake." }];
    expect(await complete({ messages: wake, tools: [placeTool] })).toEqual({ text: "", calls: [{ id: "call-1", name: "world_go", arguments: { place: "park" } }] });
    expect(asked[0]).toMatchObject({ op: "decide", engine: "transformers", model: "q", dtype: "q4" });
    expect(asked[0]?.tools?.map((tool) => tool.name)).toEqual(["world_go", "reply"]);
    const rounds = Array.from({ length: TOOL_ROUNDS }, (_, i) => [
      { role: "assistant" as const, content: "", tool_calls: [{ id: "c" + i, type: "function" as const, function: { name: "world_go", arguments: "{}" } }] },
      { role: "tool" as const, content: "ok", tool_call_id: "c" + i },
    ]).flat();
    expect(await complete({ messages: [...wake, ...rounds], tools: [placeTool] })).toEqual({ text: "Off to the park.", calls: [] });
    expect(asked[1]).toMatchObject({ op: "chat" });
  });

  it("drives Daimon's browser session: the model's tool call runs the agent's tool, then it answers", async () => {
    const mind = societyModule({ ...await loadMindModule() });
    const went: unknown[] = [];
    const tool: AgentTool & { label: string; description: string; parameters: unknown } = {
      name: "world_go", label: "Go", description: "Walk to a place.",
      parameters: mind.Type.Object({ place: mind.Type.String({ enum: ["park", "east-market"] }) }),
      async execute(_id, params) { went.push(params); return { content: [{ type: "text", text: "On the way" }], details: {} }; },
    };
    let turns = 0;
    const seen: ChatRequest[] = [];
    // The worker fills in decisions from the actions it is offered: the walk's places come from the tool's schema.
    const complete = localComplete(async (request) => {
      const tools = (request as { tools: { name: string; fields: { options?: string[] }[] }[] }).tools;
      turns += 1;
      const place = tools.find((tool) => tool.name === "world_go")?.fields[0]?.options?.[1];
      return turns === 1 && place ? { name: "world_go", arguments: { place } } : { name: "reply", arguments: { text: "Off to the market." } };
    }, browserRun);
    const stream = chatStream(mind, { api: "browser", provider: "transformers-js", model: "q" }, (request) => { seen.push(request); return complete(request); });
    const session = new mind.Session({ getApiKey: () => "none", model: mind.registerFauxProvider().getModel(), streamFn: stream, systemPrompt: "You are Ada.", tools: [tool] });
    let reply = "";
    session.subscribe((event) => {
      const content = event.type === "message_end" && event.message?.role === "assistant" && Array.isArray(event.message.content) ? event.message.content as { type: string; text?: string }[] : [];
      const text = content.map((part) => part.text ?? "").join("");
      if (text) reply = text;
    });
    await session.prompt("It is 08:00. What do you do?");
    expect(went).toEqual([{ place: "east-market" }]);
    expect(reply).toBe("Off to the market.");
    expect(seen[1]?.messages.at(-1)).toMatchObject({ role: "tool", content: "On the way" });
  });
});
