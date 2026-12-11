// A body fixed at its post (a counter machine) in the mind run: it stands at the counter from the start, makes the
// menu there, and every way of walking off is turned down in plain words, so no mind ever moves it.
import { describe, expect, it } from "vitest";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { loadMindModule } from "./mind-payload.ts";
import { societyModule } from "./society-payload.ts";
import { verbTools } from "./society-verbs.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);
const agent = (id: string, name: string, extra: Partial<AgentMindSpec> = {}): AgentMindSpec =>
  ({ id, name, body: "llm", rules: "deterministic", voice: false, home: "cafe", ...extra });

function cafe() {
  const where: Record<string, Whereabouts> = { rig: { place: "cafe", moving: false }, max: { place: "cafe", moving: false } };
  const view: WorldView = { time: "08:00", minute: 480, places: [], where: (id) => where[id] ?? { moving: false } };
  const places = [
    worldPlace({ id: "cafe", name: "Brewed", kind: "shop", label: "cafe", members: ["rig", "max"], bundles: [
      { bundle: "room-with-rules" }, { bundle: "counter-service", params: { staff: ["rig", "max"], menu: [{ item: "espresso", price: 3, use: "drink" }] } },
      { bundle: "seating", params: { tables: 2 } },
    ] }),
    worldPlace({ id: "park", name: "Park", kind: "park" }),
  ];
  const world = createWorld({ seed: "fixed", agents: [agent("rig", "Rig", { stationary: true }), agent("max", "Max")], places, view, wake: () => {} });
  const gone: string[] = [];
  const tools = (id: string) => verbTools({
    mind, world, transport: { roomMessages: async () => ({ messages: [] }), send: async () => {} }, networks: [], phoneRoom: (a, b) => a + b,
    goPlace: (who, to) => gone.push(who + " -> " + to), board: (who, line) => gone.push(who + " boards " + line),
    leave: (who, stop) => gone.push(who + " off at " + stop), acted: () => {}, said: () => {}, wake: () => {},
  }, id);
  const call = async (id: string, verb: string, params: object = {}): Promise<string> => {
    const tool = tools(id).find((entry) => entry.name === verb);
    if (!tool) throw Error("no verb " + verb);
    return (await tool.execute("call", params)).content.map((part) => part.text ?? "").join("");
  };
  world.settle(new Map());
  return { world, call, gone };
}

describe("a stationary body in the mind run", () => {
  it("stands at the counter, makes the menu there and is never walked off", async () => {
    const { world, call, gone } = cafe();
    expect(world.of("rig").spot).toBe("counter");
    expect(world.of("max").spot).toBeUndefined();
    expect(await call("rig", "use", { thing: "espresso machine", action: "make espresso" })).toMatch(/You start: make espresso/);
    for (const [verb, params] of [["go", { to: "Park" }], ["go", { to: "table 1" }], ["leave", {}]] as const)
      expect(await call("rig", verb, params)).toMatch(/cannot walk or step out/);
    expect(world.of("rig").spot).toBe("counter");
    expect(gone).toEqual([]);
    const wake = world.wakeInput("rig", { reach: [], posts: [], messages: 0 });
    expect([wake.spots, wake.places, wake.leaveTo]).toEqual([[], [], undefined]);
    expect(await call("max", "go", { to: "Park" })).toMatch(/On the way to Park/);
  });
});
