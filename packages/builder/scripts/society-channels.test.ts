import type { NetworkSpec } from "@noopolis/model";
import { expect, it } from "vitest";
import type { ChatTool } from "./chat-adapter.ts";
import { actionFormat } from "./society-action-format.ts";
import { setup } from "./society-autonomy-fixture.ts";
import { channelTargets } from "./society-channels.ts";

const tools: ChatTool[] = ["say", "wait"].map(name => ({
  type: "function", function: { name, description: name, parameters: name === "say" ? {
    required: ["text"], properties: Object.fromEntries(["text", "to", "volume", "on"].map(key => [key, { type: "string" }])),
  } : {} },
}));
const network: NetworkSpec = { id: "internet", name: "Internet", recipe: "internet", places: ["flat"], members: null };

function scene(nets: NetworkSpec[] = [network]) {
  const { world, where } = setup();
  const id = "lucia";
  const targets = () => channelTargets(world, id, nets);
  const choose = () => {
    const response = actionFormat({ seed: "channels", targets }, tools, [{ role: "user", content: "At home." }], 1);
    if (!response) throw Error("no request");
    const parse = (args: object) => response.parse(JSON.stringify({ name: "say", arguments: { text: "Hello.", ...args } })).calls;
    return { parse, request: response.request, prompt: response.request.messages[0]?.content };
  };
  const phone = () => world.addItem(id, { id: "m", label: "mobile phone", count: 1, kind: "tool" });
  return { world, where, targets, phone, choose };
}

it("separates room speech, private messages and public posts without disclosing a recipient's presence", () => {
  const s = scene();
  s.phone();
  const { parse, request, prompt } = s.choose();
  expect(prompt).toContain("aloud");
  expect(prompt).toContain("phone");
  expect(prompt).toContain("Agora");
  const variants = JSON.parse(JSON.stringify(request.response_format.json_schema.schema)) as {
    anyOf: { properties: { name: { enum: string[] }; arguments: { properties: Record<string, object>; required: string[] } } }[];
  };
  const fields = variants.anyOf.filter(a => a.properties.name.enum[0] === "say").map(v => v.properties.arguments);
  expect(fields.map(f => f.required)).toEqual([["text"], ["on", "to", "text"], ["on", "text"]]);
  expect(fields.map(f => Object.keys(f.properties))).toEqual([["text", "to", "volume"], ["on", "to", "text"], ["on", "text"]]);
  for (const args of [{}, { to: "@nico", volume: "shout" }, { volume: "whisper" }, { on: "phone", to: "@nico" }, { on: "Agora" }])
    expect(parse(args)).toMatchObject([{ name: "say", arguments: { text: "Hello.", ...args } }]);
  for (const args of [{ on: "phone" }, { on: "Agora", to: "@nico" }, { on: "to@diego" }, { on: "@nico" },
    { volume: "quietly" }, { on: "phone", to: "@lucia" }, { on: "phone", volume: "shout", to: "@diego" }])
    expect(parse(args)).toHaveLength(0);
  s.where.nico = { place: "flat", moving: false };
  expect(s.targets().fields["say.to"]).toEqual(["@diego", "@alma", "@nico"]);
});

it("refreshes reach for each decision and leaves voice available in a quiet place", () => {
  const s = scene([network, { ...network, id: "club", name: "Staff", members: ["nico"] }]);
  expect(s.choose().prompt).not.toContain("Staff");
  expect(s.targets().fields["read.from"]).toEqual(["here", "signs", "Agora"]);
  expect(s.choose().parse({ on: "phone", to: "@nico" })).toHaveLength(0);
  expect(s.choose().parse({ on: "Agora" })).toHaveLength(1);
  s.where.lucia = { place: "shop", moving: false };
  expect(s.choose().parse({ on: "Agora" })).toHaveLength(0);
  expect(s.targets().fields["read.from"]).toEqual(["here", "signs"]);
  expect(s.choose().parse({})).toHaveLength(1);
  s.phone();
  expect(s.choose().parse({ on: "phone", to: "@nico" })).toHaveLength(1);
  expect(s.choose().parse({ on: "Staff" })).toHaveLength(0);
  expect(s.world.targets("lucia").fields["say.on"]).toBeUndefined();
});

it("never turns a network named phone into a private call", () => {
  const s = scene([{ ...network, id: "club", name: "PHONE" }]);
  expect(s.choose().parse({ on: "phone", to: "@diego" })).toHaveLength(0);
  expect(s.choose().parse({ on: "club" })).toHaveLength(1);
});
