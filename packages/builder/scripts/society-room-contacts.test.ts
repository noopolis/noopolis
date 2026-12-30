import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, wakeParts, type BodySpan } from "@noopolis/model";
import { mind, setup } from "./society-autonomy-fixture.ts";
import { briefEntries } from "./society-room-contacts.ts";
import { logWake, sensedSituation } from "./society-turn-evidence.ts";
import { verbTools } from "./society-verbs.ts";

function arrange() {
  const { view, where, agents, world, autonomy } = setup();
  const spec = agents.find(s => s.id === "lucia");
  if (!spec) throw new Error("Missing participant");
  const advance = (tick: number) => {
    view.simSecondsPerTick = 1;
    view.tick = tick;
    world.clock(tick);
  };
  advance(0);
  world.of("alma").spot = "bathroom";
  world.of("lucia").spot = "kitchen";
  world.of("diego").spot = "living room";
  const go = async (id: string, to: string) => {
    const tools = verbTools({ mind, world, networks: [], phoneRoom: () => "room", goPlace: () => {}, board: () => {},
      leave: () => {}, acted: () => {}, said: () => {}, wake: () => {},
      transport: { send: async () => {}, roomMessages: async () => ({ messages: [] }) } }, id);
    const tool = tools.find(t => t.name === "go");
    if (!tool) throw new Error("Missing go");
    return (await tool.execute("move", { to })).content.map(part => part.text ?? "").join("");
  };
  const observe = async () => {
    const parts = wakeParts(world.wakeInput(spec.id, { messages: 0, posts: [], reach: [] }));
    const initial = sensedSituation(parts, world, spec, view);
    const heard = await autonomy.enrichWake(spec, parts, "", "");
    const text = autonomy.formatDeltaWake(spec, parts, "", true);
    logWake(world, spec.id, view.tick ?? 0, text, heard, view);
    return { initial: initial.situation, text };
  };
  return { world, go, observe, advance, where };
}

const span = (agent: string, room: string, begin: number, end: number): BodySpan => ({
  agent, room, place: "flat", begin, end, sleeping: false, taskId: "", activity: "",
});
const cue = "Alma Ruiz stepped into the kitchen while you were there.";
for (const first of [true, false]) {
  it("presents a transient home entry only if the resident was there, arrival first = " + first, async () => {
    const { world, go, observe, advance } = arrange();
    advance(3);
    world.log("wake", { agent: "alma", room: "bathroom", place: "flat" });
    world.log("wake", { agent: "lucia", room: "kitchen", place: "flat" });
    if (!first) await go("lucia", "bedroom");
    const told = await go("alma", "kitchen");
    if (first) await go("lucia", "bedroom");
    expect(told.includes("Lucía Vega")).toBe(first);
    expect(briefEntries(world, "diego")).toEqual([]);
    advance(21);
    const { text, initial } = await observe();
    expect(initial.includes(cue)).toBe(first);
    expect(text.includes(cue)).toBe(first);
    expect(briefEntries(world, "lucia")).toEqual([]);
    expect(world.roomOf("lucia")).toBe("bedroom");
    const trace = buildBehaviorTrace({ worldEvents: world.record, durationSec: 30, simSecondsPerTick: 1, body: { frames: 30,
      spans: [span("alma", "bathroom", 0, 3), span("alma", "kitchen", 3, 30),
        span("lucia", "kitchen", 0, 3), span("lucia", "bedroom", 3, 30)] } });
    expect(auditBehavior(trace).review.rooms.crossings).toMatchObject([
      { arrivalFirst: first, seen: first, shown: first, nextPromptSec: 18 },
    ]);
  });
}

it("never replays a live, stale, sleeping or unwitnessed arrival", async () => {
  const { world, where, go, advance } = arrange();
  where.diego = { place: "flat", moving: false, sleeping: true };
  await go("alma", "kitchen");
  expect(briefEntries(world, "lucia")).toEqual([]);
  await go("lucia", "bedroom");
  expect(briefEntries(world, "lucia")).toHaveLength(1);
  expect(world.record.findLast(e => e.kind === "spot" && e.agent === "lucia")?.sight).toMatchObject({ by: [] });
  where.diego = { place: "flat", moving: false };
  expect(briefEntries(world, "diego")).toEqual([]);
  advance(121);
  expect(briefEntries(world, "lucia")).toEqual([]);
});

it("never reports an entrant's later movements, resets on sleep and leaves no old cue on return", async () => {
  const { world, go, advance } = arrange();
  await go("alma", "kitchen");
  await go("lucia", "bedroom");
  advance(15);
  await go("alma", "living room");
  const notes = briefEntries(world, "lucia");
  expect(notes).toHaveLength(1);
  expect(notes[0]?.note).not.toContain("living room");
  world.log("sleep", { agent: "lucia" });
  expect(briefEntries(world, "lucia")).toEqual([]);
});

it("reports only the change of view when a person moves to another room or leaves the home", async () => {
  for (const outside of [true, false]) {
    const { world, where, advance, observe } = arrange();
    world.of("alma").spot = "kitchen";
    await observe();
    advance(1);
    if (outside) where.alma = { moving: true, to: "shop" };
    else world.of("alma").spot = "bedroom";
    const away = (await observe()).text;
    expect(away).toContain("No longer in view: Alma Ruiz.");
    expect(away).not.toMatch(/stepped out|Alma Ruiz.*(?:bedroom|shop)\./);
    advance(2);
    where.alma = { place: "flat", moving: false };
    world.of("alma").spot = "kitchen";
    expect((await observe()).text).toContain("Now in view: Alma Ruiz.");
    advance(3);
    expect((await observe()).text).not.toContain("Now in view:");
  }
});

it("does not turn falling asleep or waking beside someone into a departure or arrival", async () => {
  const { world, where, advance, observe } = arrange();
  world.of("alma").spot = world.of("lucia").spot = "bedroom";
  await observe();
  advance(1);
  where.alma = { place: "flat", moving: false, sleeping: true };
  expect((await observe()).text).not.toMatch(/stepped out|No longer in view/);
  advance(2);
  where.alma = { place: "flat", moving: false };
  expect((await observe()).text).not.toMatch(/Just walked in|Now in view/);
});
