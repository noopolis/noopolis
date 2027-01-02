import { decisionTools } from "./chat-decision.ts";
import { expect, it } from "vitest";
import type { ChatMessage, ChatTool } from "./chat-adapter.ts";
import { actionFormat } from "./society-action-format.ts";
import { setup } from "./society-autonomy-fixture.ts";
import { parseCompanionGo } from "./society-companions.ts";
import { endpointComplete } from "./society-models.ts";

const tool = (name: string, required: string[], extra: string[] = []): ChatTool => ({
  type: "function", function: { name, description: "Choose " + name, parameters: { required,
    properties: Object.fromEntries([...required, ...extra].map(field => [field, { type: "string" }])) } },
});
const tools = [tool("say", ["text"], ["to", "on", "volume"]), tool("go", ["to"]), tool("wait", [], ["for"]),
  tool("use", ["thing", "action"]), tool("take", ["item"])];
const config = { seed: "test/actor", targets: () => ({
  fields: { "go.to": ["cafe"], "take.item": ["none"] },
  dependent: { "use.action": { on: "thing", options: { mug: ["fill"], chair: ["sit"] } } },
}) };
const messages: ChatMessage[] = [{ role: "system", content: "Be Ada." }, { role: "user", content: "Earlier." },
  { role: "assistant", content: "", tool_calls: [{ type: "function", id: "1", function: { name: "wait", arguments: "{}" } }] },
  { role: "tool", tool_call_id: "1", content: "You wait." }, { role: "user", content: "Now." }];
const call = (name: string, args: object) => JSON.stringify({ name, arguments: args });

it("offers one choice with the optional fields, bounded history and the targets at decision time", () => {
  const packet = actionFormat(config, tools, messages, 1);
  if (!packet) throw Error("No schema.");
  expect(packet.request.temperature).toBe(0.55);
  for (const temperature of [0, 0.85, 2]) {
    expect(actionFormat({ ...config, temperature }, tools, messages, 1)?.request).toEqual({ ...packet.request, temperature });
  }
  const payload = JSON.stringify(packet.request);
  expect(payload).toContain("Earlier.");
  expect(payload).toContain("Result: You wait.");
  expect(payload).toContain("Now.");
  expect(payload).not.toContain("Choose take");
  expect(payload).toContain("Use a listed object and one of its actions.");
  expect(payload).not.toContain("Choose use");
  expect(packet.request.seed).toBe(actionFormat(config, tools, messages, 1)?.request.seed);
  expect(packet.request.seed).not.toBe(actionFormat(config, tools, messages, 2)?.request.seed);
  const examples = [
    ["wait", {}], ["wait", { for: "10 minutes" }], ["go", { to: "cafe" }], ["use", { thing: "mug", action: "fill" }],
    ["say", { text: "Hi!" }], ["say", { to: "@pat", text: "See you.", on: "phone" }],
    ["say", { text: "Wait!", volume: "shout" }],
  ] as const;
  for (const [name, args] of examples)
    expect(packet.parse(call(name, args))).toEqual({ text: "", calls: [{ id: "call-1-0", name, arguments: args }] });
});

it("rejects unoffered actions, impossible combinations, malformed arguments, prose and multiple choices", () => {
  const packet = actionFormat(config, tools, messages, 4);
  for (const text of ["", "no action", "{", "null", call("say", {}), call("go", { to: "bakery" }),
    call("wait", []), call("wait", { for: 30 }), call("wait", { extra: "yes" }), call("take", { item: "none" }),
    call("use", { thing: "chair", action: "fill" }), call("other", {}), "I choose " + call("wait", {}),
    JSON.stringify([call("wait", {}), call("wait", {})]), '{"name":"wait","arguments":{},"extra":1}'])
    expect(packet?.parse(text)).toEqual({ text, calls: [] });
  expect(actionFormat(undefined, tools, messages, 1)).toBeUndefined();
  expect(actionFormat(config, [tool("memory", [])], messages, 1)).toBeUndefined();
  expect(actionFormat(config, [], messages, 1)).toBeUndefined();
});

it("emits a single validated tool call and preserves provider usage, retry hooks and the native default", async () => {
  const requests: object[] = [], recorded: object[] = [], statuses: number[] = [];
  const hooks = { payload: async (body: object) => { recorded.push(body); return body; },
    response: async (status: number) => { statuses.push(status); } };
  const response = (content: string): typeof fetch => async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)) as object);
    return Response.json({ choices: [{ message: { content } }], usage: { prompt_tokens: 220, completion_tokens: 20 } });
  };
  const text = call("say", { text: "Ready?", to: "@pat" });
  const api = endpointComplete("http://localhost/v1", "", "local", response(text), { historyWakes: 4, fastClose: true, structuredActions: config });
  const reply = await api({ tools, messages }, undefined, hooks);
  expect(reply).toMatchObject({ calls: [{ name: "say", arguments: { text: "Ready?", to: "@pat" } }], usage: { input: 220, output: 20 } });
  expect(recorded).toEqual(requests);
  expect(statuses).toEqual([200]);
  expect(requests[0]).toMatchObject({ response_format: { type: "json_schema" } });
  expect(requests[0]).not.toHaveProperty("tools");
  await api({ tools: [], messages }, undefined, hooks);
  expect(requests[1]).not.toHaveProperty("response_format");
  const normal = endpointComplete("http://localhost/v1", "", "local", response("Done."));
  await normal({ tools, messages });
  expect(requests[2]).toHaveProperty("tools");
  expect(requests[2]).not.toHaveProperty("response_format");
});

it("offers one contact or the whole room, without confusing the address book with presence", () => {
  const { world } = setup();
  const targets = () => world.targets("alma");
  expect(targets().fields["say.to"]).toEqual(["@lucia", "@diego", "@nico"]);
  const packet = actionFormat({ seed: "test/child", actor: "Alma Ruiz", targets }, tools, messages, 2);
  if (!packet) throw Error("No schema.");
  expect(packet.request.messages.at(-1)?.content).toContain("You are Alma Ruiz");
  expect(messages.at(-1)?.content).toBe("Now.");
  for (const args of [{ text: "Hi." }, { text: "Hi.", to: "@lucia" }, { text: "Hi.", to: "@nico", on: "phone" }])
    expect(packet.parse(call("say", args)).calls[0]?.arguments).toEqual(args);
  for (const to of ["@alma", "@lucia and @diego", "@nobody"])
    expect(packet.parse(call("say", { text: "Hi.", to })).calls).toEqual([]);
});

it("shows other uses of an occupied object but never invites restarting an ongoing action", () => {
  const { world, autonomy } = setup();
  world.of("lucia").spot = "kitchen";
  const menu = () => world.targets("lucia").dependent?.["use.action"]?.options["kettle"];
  const visible = () => world.wakeInput("lucia", { reach: [], posts: [], messages: 0 }).things.join(" ");
  expect(menu()).toContain("boil water");
  expect(visible()).toContain("boil water");
  autonomy.startTask("lucia", "boil water", 90, 0, { taskId: "water", room: "kitchen", place: "flat", prop: "kettle" });
  expect(menu()).not.toContain("boil water");
  expect(menu()).toContain("make coffee");
  expect(visible()).not.toContain("boil water");
  expect(visible()).toContain("make coffee");
  autonomy.tasks.interrupt("lucia", "changed plans");
  expect(menu()).toContain("boil water");
});

it("keeps personal choices separate from fresh observations and errors during the current turn", () => {
  const speak: ChatMessage = { role: "assistant", content: "", tool_calls: [
    { type: "function", id: "2", function: { name: "say", arguments: JSON.stringify({ text: 'Wait, "here"?', to: "@pat" }) } },
  ] };
  const input: ChatMessage[] = [...messages.slice(0, 2), speak, { role: "tool", tool_call_id: "2", content: "Said aloud." },
    { role: "user", content: "Pat said no." }, { role: "assistant", content: "", tool_calls: [
      { type: "function", id: "3", function: { name: "go", arguments: '{"to":"cafe"}' } }] },
    { role: "tool", tool_call_id: "3", content: "The cafe is closed." }];
  const original = structuredClone(input);
  const turns = actionFormat(config, tools, input, 3)?.request.messages;
  expect(input).toEqual(original);
  expect(turns?.map(e => e.role)).toEqual(["system", "user", "assistant", "user"]);
  expect(turns?.[2]?.content).toBe(call("say", { text: 'Wait, "here"?', to: "@pat" }));
  const text = turns?.map(t => t.content).join("\n") ?? "";
  expect(text.split('Wait, ')).toHaveLength(2);
  expect(turns?.at(-1)?.content).not.toContain("Wait, ");
  const order = ["Earlier observation", "Earlier.", '"name":"say"', "Result: Said aloud.", "Current observation", "Pat said no.",
    "You tried go", "Result: The cafe is closed.", "Choose one action now."].map(s => text.indexOf(s));
  expect(order.every((i, n) => i >= 0 && i > (order[n - 1] ?? -1))).toBe(true);
});

it("can ask someone here to come along but cannot start a trip with an unseen contact", () => {
  const { world, view } = setup();
  const targets = () => world.targets("alma");
  const decision = (to: string) => actionFormat({ seed: "companions", targets }, tools, messages, 1)?.parse(call("go", { to })).calls[0];
  for (const to of ["Día", "Día with @diego", "with @lucia", "Día with @lucia and @diego"])
    expect(decision(to)?.arguments).toEqual({ to });
  expect(parseCompanionGo("Día with @lucia and @diego", world.who)).toMatchObject({ companionIds: ["lucia", "diego"] });
  expect(decision("Día with @nico")).toBeUndefined();
  expect(decision("kitchen with @lucia")).toBeUndefined();
  world.of("diego").spot = "bedroom";
  expect(decision("Día with @diego")).toBeUndefined();
  expect(decision("Día with @lucia")).toBeDefined();
  view.civic = { rules: [], closed: { shop: "closed" }, home: {} };
  expect(decision("Día with @lucia")).toBeUndefined();
});

it("attaches only post-hook counts to the matching public speech, without adding a world event", async () => {
  const { world } = setup();
  const words = "Should we look for it downstairs?";
  let choice = call("say", { text: words });
  const send: typeof fetch = async () => Response.json({ choices: [{ message: { content: choice } }] });
  const hooks = { payload: async () => ({ messages: [{ role: "user", content: "private\n" + words + "\n" + words }] }),
    response: async () => {} };
  const packet = { ...config, spoken: (text: string, counts: import("@noopolis/model").InputWording) => world.submitted("lucia", text, counts) };
  const api = endpointComplete("http://localhost/v1", "", "local", send, { structuredActions: packet });
  const ask = () => api({ tools, messages }, undefined, hooks);
  await ask();
  world.speak("diego", words, "normal");
  world.speak("lucia", words, "normal");
  world.speak("lucia", words, "normal");
  const lines = world.record.filter(e => e.kind === "say");
  expect(lines.map(e => e.inputWording)).toEqual([undefined, { words: 6, peak: 2, system: 0, conversation: 2, full: 2 }, undefined]);
  for (const kind of ["session", "wake", "decided", "verb", "say"]) {
    await ask();
    world.log(kind, { agent: "lucia", text: "Another line." });
    world.speak("lucia", words, "normal");
  }
  choice = call("say", { text: words, on: "phone", to: "@pat" });
  await ask();
  world.speak("lucia", words, "normal");
  expect(world.record.filter(r => r.inputWording)).toHaveLength(1);
  expect(JSON.stringify(world.record)).not.toContain("private");
});

it("keeps a historical action with its result and leaves unmatched attempts visible as attempts", () => {
  const turn = (extra: ChatMessage[]) => actionFormat(config, tools, [...messages.slice(0, 2), ...extra,
    { role: "user", content: "Now." }], 2)?.request.messages ?? [];
  const tried = { role: "assistant" as const, content: "", tool_calls: [{ type: "function" as const, id: "g",
    function: { name: "go", arguments: '{"to":"cafe"}' } }] };
  const feedback = { role: "tool" as const, tool_call_id: "g", content: "Closed." };
  const result = turn([tried, feedback]);
  expect(result.at(-2)).toEqual({ role: "assistant", content: call("go", { to: "cafe" }) });
  expect(result.at(-1)?.content).toContain("Result: Closed.");
  for (const prior of [[tried], [tried, { ...feedback, tool_call_id: "other" }], [{ ...tried, content: "perhaps" }, feedback]]) {
    const unmatched = turn(prior);
    expect(unmatched.some(m => m.role === "assistant")).toBe(false);
    expect(unmatched.at(-1)?.content).toContain("You tried go");
  }
});

it("drops only dated reminders duplicated in later retained observations, preserving speech, actions and the latest recap", () => {
  const heading = "Recent actions and words. Check these against older plans. ";
  const words = "I can bring the bag and the scissors.";
  const quote = "10:00 you said “" + words + "”", first = "09:48 you said “" + words + "”", failed = "09:59 unsuccessful take book";
  const old = "10:00.\nNew: Pat said “" + words + "” " + heading + [failed, quote, first].join(" | ");
  const same = "10:01.\nPat said “" + words + "”\n" + heading + quote;
  const latest = "10:01.\n" + heading + [quote, quote].join(" | ");
  const raw: ChatMessage[] = [
    { role: "system", content: heading + quote },
    { role: "user", content: old }, ...messages.slice(2, 4), { role: "user", content: same },
    ...messages.slice(2, 4), { role: "user", content: latest },
  ];
  const original = structuredClone(raw);
  const result = actionFormat(config, tools, raw, 3)?.request.messages;
  expect(raw).toEqual(original);
  expect(result?.[0]?.content).toContain(heading + quote);
  expect(result?.[1]?.content).toContain(old.replace(quote + " | ", ""));
  expect(result?.[3]?.content).toContain("Pat said “" + words + "”");
  expect(result?.[3]?.content).not.toContain(heading);
  expect(result?.at(-1)?.content).toContain(latest);
});

it("keeps quoted delimiters, undated memories and different reminders intact across turns", () => {
  const heading = "Recent actions and words. Check these against older plans. ";
  const before = "10:00 you said “bread | flour” | 10:00 you said “tea” | earlier visit";
  const after = "10:00 you said “bread | milk” | 10:00 you said “water” | earlier visit";
  const input: ChatMessage[] = [{ role: "user", content: heading + before }, ...messages.slice(2, 4),
    { role: "user", content: heading + after }];
  expect(actionFormat(config, tools, input, 2)?.request.messages[1]?.content).toContain(before);
});

it("keeps the room visible while approaching but offers only commands available before arrival", () => {
  const { world, view } = setup();
  const actor = "lucia";
  world.of(actor).spot = "kitchen";
  const targets = () => world.targets(actor);
  const commands = [...tools, tool("leave", []), tool("hand", ["item", "to"]), tool("read", [], ["from"])];
  const menu = () => decisionTools(commands, targets()).map(t => t.name);
  expect(menu()).not.toContain("hand");
  world.addItem(actor, { id: "book", kind: "tool", label: "book", count: 1 });
  expect(menu()).toContain("hand");
  const ask = () => actionFormat({ seed: "approach", targets }, commands, messages, 1);
  view.simTimeSec = 451;
  world.roomWalks.set(actor, 451);
  for (const seconds of [0, 1, 8, 9]) {
    view.simTimeSec = 451 + seconds;
    expect(targets().fields["use.thing"]).toContain("kettle");
    expect(menu()).toEqual(["say", "wait", "read"]);
    const packet = ask();
    expect(packet?.parse(call("use", { thing: "kettle", action: "boil water" })).calls).toHaveLength(0);
    expect(packet?.parse(call("say", { text: "I heard you." })).calls).toHaveLength(1);
    expect(packet?.request.messages[0]?.content).not.toContain("- go {");
    expect(packet?.request.messages[0]?.content).toContain("- read {");
    expect(world.targets("diego").unavailable).toBeUndefined();
  }
  for (const seconds of [10, 11, -1]) {
    view.simTimeSec = 451 + seconds;
    expect(menu()).toEqual(commands.map(tool => tool.function.name));
    expect(ask()?.parse(call("use", { thing: "kettle", action: "boil water" })).calls).toHaveLength(1);
  }
});
