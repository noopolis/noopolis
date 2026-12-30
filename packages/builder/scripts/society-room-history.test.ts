import { expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import { setup } from "./society-autonomy-fixture.ts";
import { endpointComplete, roomWindow } from "./society-models.ts";
import type { ChatMessage, ChatTool } from "./chat-adapter.ts";

const choices: ChatTool[] = ["say", "wait"].map(name => ({ type: "function", function: { name, description: name, parameters: {} } }));

/** Read the outgoing serialized body in a test double, after history trimming,
 * context compaction, schema conversion and provider hooks. */
async function requests(historyWakes: number, structured: boolean, turns = 18) {
  const { world, agents, autonomy } = setup();
  const agent = agents[1];
  if (!agent) throw Error("Missing fixture resident");
  const snapshots: string[][] = [], messages: ChatMessage[] = [{ role: "system", content: "World." }];
  const send: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { messages: ChatMessage[] };
    snapshots.push(body.messages.filter(m => m.role === "user").map(m => m.content));
    return Response.json({ choices: [{ message: { content: '{"name":"wait","arguments":{}}' } }] });
  };
  const window = roomWindow({ source: "endpoint", ref: "test", provider: "local", model: "local", baseUrl: "", key: "", historyWakes });
  const run = endpointComplete("http://localhost/v1", "", "local", send, { historyWakes, fastClose: true,
    structuredActions: structured ? { seed: "room", targets: () => ({ fields: {} }) } : undefined });
  const hooks = { payload: async (body: object) => body, response: async () => {} };
  for (let n = 0; n < turns; n++) {
    const parts = wakeParts(world.wakeInput(agent.id, { posts: [], messages: 0, reach: [] }));
    const text = autonomy.formatDeltaWake(agent, parts, "", window);
    messages.push({ role: "user", content: "Wake event:\n" + text });
    await run({ messages, tools: choices }, undefined, hooks);
    messages.push({ role: "assistant", content: "", tool_calls: [{ type: "function", id: String(n), function: { name: "wait", arguments: "{}" } }] },
      { role: "tool", tool_call_id: String(n), content: "You wait." });
  }
  return snapshots;
}

it("keeps a room, exits and usable things across history evictions in native and structured requests", async () => {
  for (const structured of [true, false]) {
    for (const size of [4, 1, 2, 3, 5, 6, 8, 12, 16]) {
      const payloads = await requests(size, structured);
      expect(payloads).toHaveLength(18);
      const missing = payloads.flatMap((parts, i) => ["Vega Flat", "Exits:", "Things:"].every(s => parts.join("\n").includes(s)) ? [] : [i + 1]);
      expect(missing, JSON.stringify({ size, structured })).toEqual([]);
      if (!structured) expect(payloads.every(p => p.length <= size)).toBe(true);
    }
  }
});

it("uses the actual endpoint defaults and retains the existing full world prompt elsewhere", () => {
  const base = { source: "endpoint", ref: "test", provider: "local", model: "local", baseUrl: "", key: "" } as const;
  expect(roomWindow(base)).toEqual({ anchorEvery: 1 });
  expect(roomWindow({ ...base, model: "gpt-test" })).toEqual({ anchorEvery: 6 });
  expect(roomWindow({ ...base, model: "gpt-test", historyWakes: 2 })).toEqual({ anchorEvery: 2 });
  expect(roomWindow(undefined)).toBe(false);
});

it("updates the description when a stop becomes available without a room change", () => {
  const { world, autonomy, agents } = setup();
  const resident = agents[0];
  if (!resident) throw Error("Missing fixture resident");
  const base = wakeParts(world.wakeInput(resident.id, { posts: [], messages: 0, reach: [] }));
  const ask = (exits: string[]) => autonomy.formatDeltaWake(resident, { ...base, exits }, "", { anchorEvery: 4 });
  expect(ask(["Depot"])).toContain("Exits: Depot.");
  expect(ask(["Depot"])).not.toContain("Exits:");
  expect(ask(["Station"])).toContain("Exits: Station.");
  const departed = ask([]);
  expect(departed).toContain("Vega Flat");
  expect(departed).toContain("Exits: none listed.");
});
