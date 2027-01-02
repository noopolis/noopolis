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

it("ends a structured observation with this location and visible audience without leaking unseen listeners", () => {
  const { world, agents, autonomy, where, view } = setup();
  const person = agents.find(a => a.id === "lucia");
  if (!person) throw Error("Missing resident");
  const mode = roomWindow({ source: "endpoint", ref: "test", provider: "local", model: "local", baseUrl: "", key: "",
    historyWakes: 4, structuredActions: { seed: "fixture" } });
  const last = () => autonomy.formatDeltaWake(person, wakeParts(world.wakeInput(person.id, { posts: [], messages: 0, reach: [] })),
    "", mode).split("\n").at(-1);
  expect(last()).toContain("Now at Vega Flat");
  expect(last()).toContain("Diego Ruiz");
  expect(last()).not.toContain("Nico");
  view.simTimeSec = 300;
  world.speak("diego", "I need to find my missing umbrella before it rains again.", "normal");
  world.speak("alma", "Can anyone tell me what happened with my book?", "normal");
  view.simTimeSec++;
  world.clock(1);
  expect(last()).toContain("Voices overlap.");
  expect(last()).not.toMatch(/umbrella|book|seconds/);
  where.diego = { place: "shop", moving: false };
  where.alma = { place: "shop", moving: false };
  world.clock(2);
  expect(last()).toContain("No one awake in sight");
  expect(last()).not.toMatch(/Diego|Alma|Nico|Voices/);
});

it("puts current executable household actions next to a structured choice, including on a delta", () => {
  const { world, agents, view, autonomy } = setup();
  const actor = agents.find(a => a.id === "lucia");
  if (!actor) throw Error("Missing actor");
  const { id } = actor;
  view.simTimeSec = 0;
  world.of(id).spot = "kitchen";
  const ask = (structured = true) => autonomy.formatDeltaWake(actor, wakeParts(world.wakeInput(id, { posts: [], messages: 0, reach: [] })),
    "", { structured, anchorEvery: 4 });
  expect(ask(false)).not.toContain("Actions here");
  const next = ask();
  expect(next).not.toContain("Things:");
  expect(next).toContain("Actions here");
  expect(next).toContain("kettle → boil water");
  expect(next).toContain("go → living room");
  expect(next).not.toContain("go → kitchen");
  expect(next).not.toMatch(/desk →|sleep|take shower|Nico|transfer/);
  autonomy.startTask(id, "boil water", 90, 0, { taskId: "water", room: "kitchen", place: "flat", prop: "kettle" });
  expect(ask()).not.toContain("boil water");
  autonomy.tasks.interrupt(id, "different plans");
  world.of(id).spot = "bathroom";
  world.roomWalks.set(id, 0);
  expect(ask()).not.toContain("Actions here");
  view.simTimeSec = 10;
  const bath = ask();
  expect(bath).toContain("sink → wash hands");
  expect(bath).not.toContain("kettle →");
  expect(bath).not.toContain("Nico");
  world.of(id).outside = true;
  expect(ask()).not.toContain("Actions here");
});
