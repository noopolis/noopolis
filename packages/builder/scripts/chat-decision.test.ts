import { describe, expect, it } from "vitest";
import { decisionBudget, decisionPrompt, decisionSchema, decisionTools, guidedDecision, readDecision, REPLY, type TextGenerator } from "./chat-decision.ts";

const tool = (name: string, parameters: object) => ({ type: "function" as const, function: { name, description: name + " it.", parameters } });
const go = tool("world_go", { type: "object", properties: { place: { type: "string", enum: ["park", "east-market"] } }, required: ["place"] });
const send = tool("moltnet_send", { type: "object", properties: { target: { type: "string" }, text: { type: "string" }, limit: { type: "integer" } }, required: ["target", "text"] });
const forget = tool("memory_forget", { type: "object", properties: { event_ids: { type: "array" } }, required: ["event_ids"] });

describe("decisions for small models", () => {
  it("offers the tools whose required fields are strings, with their listed values", () => {
    expect(decisionTools([go, send, forget])).toEqual([
      { name: "world_go", description: "world_go it.", fields: [{ name: "place", options: ["park", "east-market"] }] },
      { name: "moltnet_send", description: "moltnet_send it.", fields: [{ name: "target" }, { name: "text" }] },
    ]);
    const tools = [...decisionTools([go]), REPLY];
    expect(decisionPrompt(tools)).toContain("- world_go {place}: world_go it.\n- reply {text}: Say in one short sentence");
    expect(decisionSchema(tools)).toMatchObject({ anyOf: [
      { properties: { name: { enum: ["world_go"] }, arguments: { properties: { place: { enum: ["park", "east-market"] } }, required: ["place"] } } },
      { properties: { name: { enum: ["reply"] }, arguments: { properties: { text: { type: "string" } } } } },
    ] });
  });

  it("reads a decision only when it names an offered action with every field valid", () => {
    const tools = [...decisionTools([go]), REPLY];
    expect(readDecision("{\"name\": \"world_go\", \"arguments\": {\"place\": \"park\"}}", tools)).toEqual({ name: "world_go", arguments: { place: "park" } });
    expect(readDecision("{\"name\": \"world_go\", \"arguments\": {\"place\": \"moon\"}}", tools)).toBeNull();
    expect(readDecision("{\"name\": \"rm_rf\", \"arguments\": {}}", tools)).toBeNull();
    expect(readDecision("I stay.", tools)).toBeNull();
  });

  it("fills a decision by choice and free text, building one JSON reply as it goes", async () => {
    const prefixes: string[] = [];
    const generator: TextGenerator = {
      async choose(prefix, options) { prefixes.push(prefix); return options.find((option) => option.startsWith("moltnet")) ?? ""; },
      async write(prefix) { prefixes.push(prefix); return " Meet me   at the park\", \"x\": 1"; },
    };
    const tools = decisionTools([go, send]);
    expect(await guidedDecision(generator, tools, 40)).toEqual({ name: "moltnet_send", arguments: { target: "Meet me at the park", text: "Meet me at the park" } });
    expect(prefixes[0]).toBe("{\"name\": \"");
    expect(JSON.parse(prefixes.at(-1) + "\"}}")).toEqual({ name: "moltnet_send", arguments: { target: "Meet me at the park", text: "" } });
    const walk = await guidedDecision({ choose: async (_prefix, options) => options.at(-1) ?? "", write: async () => "" }, decisionTools([go]), 40);
    expect(walk).toEqual({ name: "world_go", arguments: { place: "east-market" } });
  });

  it("gives a decision written in one go room for every field of its longest action", () => {
    const tools = [...decisionTools([go, send]), REPLY];
    expect(decisionBudget(tools, 60)).toBe(32 + 60 * 2);
    expect(decisionBudget([], 60)).toBe(92);
  });
});

it("constrains only free, required speech and leaves empty provider replies observable", () => {
  const say = { name: "say", description: "speak", fields: [{ name: "text" }, { name: "to", optional: true }] };
  const menu = [say, { ...say, fields: [{ name: "text", optional: true }] },
    { ...say, fields: [{ name: "text", options: ["hello"] }] }, REPLY, { name: "wait", description: "pause", fields: [] }];
  const variant = (properties: object) => ({ properties: { arguments: { properties } } });
  const string = { type: "string" };
  expect(decisionSchema(menu)).toMatchObject({ anyOf: [
    variant({ text: { ...string, minLength: 1 }, to: string }), variant({ text: string }),
    variant({ text: { ...string, enum: ["hello"] } }), variant({ text: string }), variant({}),
  ] });
  expect(JSON.stringify(decisionSchema(menu)).match(/minLength/g)).toHaveLength(1);
  for (const text of ["", " ", "¿"]) {
    const choice = { name: "say", arguments: { text } };
    expect(readDecision(JSON.stringify(choice), [say], true)).toEqual(choice);
  }
});
