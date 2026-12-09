import { describe, expect, it } from "vitest";
import { chatRequest, chatStream, parseToolCalls, textOnly, TOOL_ROUNDS, type ChatRequest } from "./chat-adapter.ts";
import { loadMindModule } from "./mind-payload.ts";
import { societyModule, type AgentTool } from "./society-payload.ts";
import { endpointComplete, localComplete } from "./society-models.ts";

const goTool = { type: "function" as const, function: { name: "world_go", description: "Walk somewhere.", parameters: { type: "object" } } };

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

  it("writes tools into the prompt for text-only models and stops offering them after a few rounds", () => {
    const base: ChatRequest = { messages: [{ role: "system", content: "You are Ada." }, { role: "user", content: "Wake." }], tools: [goTool] };
    const first = textOnly(base);
    expect(first[0]?.content).toContain("- world_go(): Walk somewhere.");
    expect(first[0]?.content).toContain("<tool_call>");
    const rounds = Array.from({ length: TOOL_ROUNDS }, (_, i) => [
      { role: "assistant" as const, content: "", tool_calls: [{ id: "c" + i, type: "function" as const, function: { name: "world_go", arguments: "{}" } }] },
      { role: "tool" as const, content: "ok", tool_call_id: "c" + i },
    ]).flat();
    const late = textOnly({ ...base, messages: [...base.messages, ...rounds] });
    expect(late[0]?.content).toBe("You are Ada.");
    expect(late.at(-1)).toEqual({ role: "user", content: "<tool_response>\nok\n</tool_response>" });
    expect(late.some((message) => message.role === "assistant" && message.content.includes("<tool_call>"))).toBe(true);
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
    const failing = (async () => new Response("nope", { status: 500 })) as typeof fetch;
    await expect(endpointComplete("http://x/v1", "k", "m", failing)({ messages: [], tools: [] })).rejects.toThrow("The endpoint answered 500");
  });

  it("runs a browser model's text through the worker and reads its calls", async () => {
    const asked: object[] = [];
    const complete = localComplete(async (request) => {
      asked.push(request);
      return "<tool_call>{\"name\": \"world_go\", \"arguments\": {\"place\": \"park\"}}</tool_call>";
    }, { source: "browser", ref: "transformers-js/q", provider: "transformers-js", model: "q", engine: "transformers", dtype: "q4" });
    const reply = await complete({ messages: [{ role: "system", content: "You are Ada." }, { role: "user", content: "Wake." }], tools: [goTool] });
    expect(reply.calls.map((call) => call.name)).toEqual(["world_go"]);
    expect(asked[0]).toMatchObject({ op: "chat", engine: "transformers", model: "q", dtype: "q4" });
  });

  it("drives Daimon's browser session: the model's tool call runs the agent's tool, then it answers", async () => {
    const mind = societyModule({ ...await loadMindModule() });
    const went: unknown[] = [];
    const tool: AgentTool & { label: string; description: string; parameters: unknown } = {
      name: "world_go", label: "Go", description: "Walk to a place.",
      parameters: mind.Type.Object({ place: mind.Type.String() }),
      async execute(_id, params) { went.push(params); return { content: [{ type: "text", text: "On the way" }], details: {} }; },
    };
    let turns = 0;
    const seen: ChatRequest[] = [];
    const stream = chatStream(mind, { api: "browser", provider: "transformers-js", model: "q" }, async (request) => {
      turns += 1;
      seen.push(request);
      return turns === 1 ? parseToolCalls("<tool_call>{\"name\": \"world_go\", \"arguments\": {\"place\": \"east-market\"}}</tool_call>", ["world_go"], turns) : { text: "Off to the market.", calls: [] };
    });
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
