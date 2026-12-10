import { describe, expect, it } from "vitest";
import { wakeText } from "@noopolis/model";
import { loadMindModule } from "./mind-payload.ts";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { societyModule } from "./society-payload.ts";
import type { Transit } from "./society-transit.ts";
import { verbTools } from "./society-verbs.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);
const agent = (id: string, name: string): AgentMindSpec => ({ id, name, body: "llm", rules: "deterministic", voice: false, home: "corner" });
const LINE = "bus-line/city";
const transit: Transit = { lines: { corner: [{ line: LINE, name: "Bus line" }] }, stops: { [LINE]: { s1: "Stop 1", s2: "Stop 2" } } };

/** Dev and Gus at a corner the bus serves; the frames are played by hand. */
function corner() {
  const where: Record<string, Whereabouts> = { dev: { place: "corner", moving: false }, gus: { place: "corner", moving: false } };
  const view: WorldView = { time: "08:00", minute: 480, places: [], where: (id) => where[id] ?? { moving: false }, transit };
  const places = [worldPlace({ id: "corner", name: "Corner", kind: "work", bundles: [{ bundle: "open-space" }, { bundle: "transit-stop" }] }),
    worldPlace({ id: "depot", name: "Depot", kind: "work", bundles: [{ bundle: "open-space" }, { bundle: "transit-stop" }] })];
  const acts: string[] = [], woken: string[] = [];
  const world = createWorld({ seed: "ride", agents: [agent("dev", "Dev Rao"), agent("gus", "Gus Hale")], places, view, wake: (id, why) => woken.push(id + ": " + why) });
  const tools = (id: string) => verbTools({
    mind, world, transport: { roomMessages: async () => ({ messages: [] }), send: async () => undefined }, networks: [], phoneRoom: (a, b) => a + "--" + b,
    goPlace: () => {}, board: (who, line) => acts.push(who + " boards " + line), leave: (who, stop, to) => acts.push(who + " off at " + stop + (to ? " (" + to + ")" : "")),
    acted: () => {}, said: () => {}, wake: () => {},
  }, id);
  const call = async (id: string, verb: string, params: object = {}): Promise<string> =>
    (await tools(id).find((tool) => tool.name === verb)?.execute("call", params))?.content.map((part) => part.text ?? "").join("") ?? "";
  const frame = (stop?: string): void => {
    const before = new Map([...world.state.keys()].map((id) => [id, world.of(id).place]));
    for (const id of ["dev", "gus"]) where[id] = { to: "corner", moving: true, riding: { line: LINE, vehicle: "bus-1", board: "s1", stage: "riding", ...(stop && { stop }) } };
    world.settle(before);
  };
  world.settle(new Map());
  return { world, call, frame, acts, woken };
}

describe("riding the city's bus", () => {
  it("lists the line under Exits where it boards, and go boards it", async () => {
    const { world, call, acts } = corner();
    expect(wakeText(world.wakeInput("dev", { reach: [], posts: [], messages: 0 }))).toContain("Exits: Bus line (board), Depot.");
    expect(world.targets("dev").fields["go.to"]).toContain("Bus line");
    expect(await call("dev", "go", { to: "bus line" })).toBe("You walk to the stop for the Bus line and wait for it.");
    expect(acts).toEqual(["dev boards " + LINE]);
    // Named before the frames show it on the line, a place is where it rides to, not a walk.
    expect(await call("dev", "go", { to: "Depot" })).toBe("You ride on and get off at the stop for Depot.");
    expect(acts).toEqual(["dev boards " + LINE, "dev off at the stop for Depot (depot)"]);
  });

  it("makes the bus a room its riders talk in, and gets a rider off at the next stop it stands at", async () => {
    const { world, call, frame, acts, woken } = corner();
    frame();
    expect(world.placeOf("dev")?.name).toBe("Bus line");
    expect(await call("dev", "say", { text: "Busy today" })).toBe("Said aloud. Within earshot: Gus Hale.");
    expect(await call("dev", "go", { to: "Nowhere" })).toBe("You are on the Bus line. Name a place to get off for, or leave at a stop.");
    expect(await call("dev", "go", { to: "Corner" })).toBe("You ride on and get off at the stop for Corner.");
    expect(acts.splice(0)).toEqual(["dev off at the stop for Corner (corner)"]);
    expect(await call("gus", "wait", { for: "Stop 2" })).toBe("You wait for Stop 2.");
    expect(await call("dev", "leave")).toBe("You get off at the next stop.");
    // The leave goes out at once; the live run holds it until the bus stands at a stop.
    expect(acts).toEqual(["dev off at the next stop"]);
    frame("s1");
    frame("s2");
    expect(woken).toContain("gus: at Stop 2");
    expect(wakeText(world.wakeInput("gus", { reach: [], posts: [], messages: 0 }))).toContain("Exits: Stop 2 (leave).");
  });
});
