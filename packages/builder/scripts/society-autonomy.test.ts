import { describe, expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import { loadMindModule } from "./mind-payload.ts";
import { societyModule, type MoltnetMessage } from "./society-payload.ts";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { createSleepBridge } from "./society-sleep-bridge.ts";
import { useThing } from "./society-use.ts";
import { physicalContext, recentExperience } from "./society-continuity.ts";
import { createAutonomy } from "./society-autonomy.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);
const agent = (id: string, name: string, home = "flat", age = 35): AgentMindSpec => ({ id, name, body: "llm", rules: "deterministic", voice: false, home, age });

function setup() {
  const clock = { time: "08:00", minute: 480, day: 0 };
  const where: Record<string, Whereabouts> = {
    lucia: { place: "flat", moving: false, activity: "eat" },
    diego: { place: "flat", moving: false, activity: "eat" },
    alma: { place: "flat", moving: false, activity: "eat" },
    nico: { place: "shop", moving: false },
  };
  const view: WorldView = {
    get time() { return clock.time; },
    get minute() { return clock.minute; },
    get day() { return clock.day; },
    places: [{ id: "flat", name: "Vega Flat", kind: "home" }, { id: "shop", name: "Día", kind: "shop" }],
    where: (id) => where[id] ?? { moving: false },
  };
  const agents = [agent("lucia", "Lucía Vega", "flat", 37), agent("diego", "Diego Ruiz", "flat", 39), agent("alma", "Alma Ruiz", "flat", 8), agent("nico", "Nico Costa", "studio", 28)];
  const places = [worldPlace({ id: "flat", name: "Vega Flat", kind: "home" }), worldPlace({ id: "shop", name: "Día", kind: "shop" })];
  const wakes: string[] = [];
  const autonomyRef: { current?: ReturnType<typeof createAutonomy> } = {};
  const world = createWorld({
    seed: "auto-test", agents, places, view,
    wake: (id, why) => { wakes.push(id + ":" + why); autonomyRef.current?.wake(id, why, 1); },
  });
  const rooms = new Map<string, MoltnetMessage[]>();
  const transport = {
    roomMessages: async (id: string) => ({ messages: rooms.get(id) ?? [] }),
  };
  const autonomy = createAutonomy({ mind, world, view, transport, agents, seed: "auto-test", startDate: "2020-03-25", track: (p) => p });
  autonomyRef.current = autonomy;
  world.settle(new Map());
  wakes.length = 0;
  return { clock, where, view, agents, world, autonomy, wakes, rooms };
}

describe("decoupled autonomous perception and wake rhythm", () => {
  it("recognizes real first names with accents, avoids interrupting directed remarks, staggers ambient bystanders, and ignores ambient noise while reading", () => {
    const { where, world, autonomy, wakes } = setup();
    world.speak("lucia", "Diego, pass the butter?", "normal");
    expect(wakes).toEqual(["diego:called?"]);
    const first = autonomy.selectWakes(2, new Set()).map((a) => a.id);
    expect(first).toContain("diego");
    expect(first).not.toContain("alma");

    // Open ambient speech wakes at most one bystander per room per beat (serialized room floor, variable 1-3 beat lag).
    wakes.length = 0;
    world.speak("lucia", "Toast is almost done.", "normal");
    const seen = new Set<string>();
    for (let beat = 2; beat <= 6; beat += 1) {
      const flatWakes = autonomy.selectWakes(beat, new Set()).map((a) => a.id).filter((id) => id === "diego" || id === "alma");
      expect(flatWakes.length).toBeLessThanOrEqual(1);
      for (const id of flatWakes) seen.add(id);
    }
    expect(seen).toEqual(new Set(["diego", "alma"]));

    where["diego"] = { place: "flat", moving: false, activity: "read" };
    where["alma"] = { place: "flat", moving: false, activity: "read" };
    autonomy.noteOutcome("diego", 6, false, false);
    autonomy.noteOutcome("alma", 6, false, false);
    world.speak("lucia", "Hmm, forgot my glasses.", "normal");
    for (let beat = 7; beat <= 10; beat += 1) {
      expect(autonomy.selectWakes(beat, new Set()).filter((a) => a.id === "diego" || a.id === "alma")).toEqual([]);
    }
  });

  it("delivers clear room speech and arrivals directly into the wake and honors voluntary wait silences", async () => {
    const { where, agents, world, autonomy, wakes } = setup();
    const prev = new Map([...world.state].map(([id, st]) => [id, st.place]));
    where["lucia"] = { place: "shop", moving: false };
    world.settle(prev);
    expect(wakes).toContain("nico:neighbor arrived");

    world.speak("lucia", "Got any flour left?", "normal");
    expect(autonomy.selectWakes(5, new Set()).some((a) => a.id === "nico")).toBe(true);
    const parts = wakeParts(world.wakeInput("nico", { reach: [], posts: [], messages: 0 }));
    await autonomy.enrichWake(agents[3]!, parts, "", "");
    expect(parts.news.some((line) => line.includes("Got any flour left?"))).toBe(true);
    expect(parts.news.some((line) => line.includes("Use read"))).toBe(false);

    // Voluntary wait keeps an agent peacefully silent across subsequent quiet beats, but symptoms wake immediately.
    autonomy.noteOutcome("nico", 5, false, false);
    expect(autonomy.selectWakes(6, new Set()).some((a) => a.id === "nico")).toBe(false);
    expect(autonomy.selectWakes(7, new Set()).some((a) => a.id === "nico")).toBe(false);
    autonomy.wake("nico", "early symptoms", 7);
    expect(autonomy.selectWakes(8, new Set()).some((a) => a.id === "nico")).toBe(true);
  });

  it("wakes parents immediately when a child calls Mom/Mamá or Dad/Papá at home", () => {
    const { where, world, wakes } = setup();
    where["lucia"] = { place: "flat", moving: false, activity: "read" };
    where["alma"] = { place: "flat", moving: false, activity: "read" };
    world.speak("alma", "Where is the string, Mamá?", "normal");
    expect(wakes).toContain("lucia:called?");
  });

  it("emits compact anchor wakes on room entry and tiny delta wakes on subsequent same-room turns", async () => {
    const { agents, where, world, autonomy } = setup();
    const parts1 = wakeParts(world.wakeInput("diego", { reach: [], posts: [], messages: 0 }));
    await autonomy.enrichWake(agents[1]!, parts1, "", "");
    const anchor = autonomy.formatDeltaWake(agents[1]!, parts1, "", true);
    expect(anchor).toContain("Vega Flat");
    expect(anchor).toContain("Exits:");

    world.speak("lucia", "Pass the salt.", "normal");
    const parts2 = wakeParts(world.wakeInput("diego", { reach: [], posts: [], messages: 0 }));
    await autonomy.enrichWake(agents[1]!, parts2, "", "");
    const delta = autonomy.formatDeltaWake(agents[1]!, parts2, "", true);
    expect(delta).toContain("Pass the salt.");
    expect(delta).not.toContain("Exits:");
    expect(delta.length).toBeLessThan(anchor.length / 2);
    autonomy.recordTurn("diego", 9, [{ kind: "verb", verb: "go", ok: false, tick: 9, time: "07:00", minute: 420 }]);
    expect(autonomy.formatDeltaWake(agents[1]!, parts2, "", true)).toContain("Exits:");
    expect(autonomy.formatDeltaWake(agents[1]!, parts2, "", true)).not.toContain("Exits:");

    where["diego"] = { place: "shop", moving: false };
    const parts3 = wakeParts(world.wakeInput("diego", { reach: [], posts: [], messages: 0 }));
    await autonomy.enrichWake(agents[1]!, parts3, "", "");
    const moved = autonomy.formatDeltaWake(agents[1]!, parts3, "", true);
    expect(moved).toContain("Exits:");
  });

  it("wakes roommates on whispered (partial) speech and suppresses low-priority wakes while walking between places", () => {
    const { where, world, autonomy, wakes } = setup();
    world.speak("diego", "Madrid put you on hold? Since when?", "whisper");
    expect(wakes.some((w) => w.startsWith("lucia:heard"))).toBe(true);

    // While walking mid-street, organic/low-priority wakes pause until arrival, while urgent phone texts still wake.
    where["lucia"] = { moving: true, to: "shop" };
    autonomy.wake("lucia", "arrived", 10);
    expect(autonomy.selectWakes(20, new Set()).some((a) => a.id === "lucia")).toBe(false);
    autonomy.wake("lucia", "a message", 20);
    expect(autonomy.selectWakes(30, new Set()).some((a) => a.id === "lucia")).toBe(true);
  });

  it("blocks normal-voice chat across closed home rooms (kitchen/bathroom/bedroom) unless shouting", () => {
    const { where, world, wakes } = setup();
    where["diego"] = { place: "flat", moving: false, activity: "stove" };
    where["alma"] = { place: "flat", moving: false, activity: "bath" };
    where["lucia"] = { place: "flat", moving: false, activity: "read" };
    wakes.length = 0;
    world.speak("diego", "Coffee is almost ready, Alma.", "normal");
    // Closed bedroom & bathroom doors muffle normal kitchen speech to gist only — neither Alma nor Lucía wakes to chat.
    expect(wakes).toEqual([]);
    // Calling out loudly across the flat (`shout`) carries clearly and wakes them.
    world.speak("diego", "Alma, breakfast!", "shout");
    expect(wakes.some((w) => w.startsWith("alma:called"))).toBe(true);
  });

  it("syncs reaction latency to exact simTimeSec across 60x->1x speed changes and pauses ambient chatter at 60x", () => {
    const clock = { time: "07:20", minute: 440, day: 0, simTimeSec: 440 * 60, simRate: 60 };
    const where: Record<string, Whereabouts> = {
      mara: { place: "flat", moving: false, activity: "kitchen" },
      julian: { place: "flat", moving: false, activity: "kitchen" },
    };
    const view: WorldView = {
      get time() { return clock.time; },
      get minute() { return clock.minute; },
      get day() { return clock.day; },
      get simTimeSec() { return clock.simTimeSec; },
      get simRate() { return clock.simRate; },
      places: [{ id: "flat", name: "Flat", kind: "home" }],
      where: (id) => where[id] ?? { moving: false },
    };
    const agents = [agent("mara", "Mara", "flat"), agent("julian", "Julián", "flat")];
    const places = [worldPlace({ id: "flat", name: "Flat", kind: "home" })];
    const autonomyRef: { current?: ReturnType<typeof createAutonomy> } = {};
    const world = createWorld({ seed: "speed-test", agents, places, view, wake: (id, why) => autonomyRef.current?.wake(id, why, 0) });
    const autonomy = createAutonomy({ mind, world, view, transport: { roomMessages: async () => ({ messages: [] }) }, agents, seed: "speed-test", track: (p) => p });
    autonomyRef.current = autonomy;
    world.settle(new Map());

    // Fast-forwarding at 60x advances 10 simulated minutes without firing organic/ambient chatter.
    for (let i = 1; i <= 10; i += 1) {
      clock.simTimeSec += 60;
      clock.minute += 1;
      expect(autonomy.selectWakes(i, new Set())).toEqual([]);
    }

    // Drop down to 1x real time: a direct greeting must wake Julián within 8 simulated seconds (not 60s!).
    clock.simRate = 1;
    autonomy.selectWakes(11, new Set());
    world.speak("mara", "Morning, Julián.", "normal");
    clock.simTimeSec += 2;
    expect(autonomy.selectWakes(12, new Set())).toEqual([]);
    clock.simTimeSec += 7;
    expect(autonomy.selectWakes(13, new Set()).map((a) => a.id)).toEqual(["julian"]);
  });

  it("sees a sleeper only in the bedroom and keeps acoustics and reach room-specific", () => {
    const { where, world } = setup();
    where["diego"] = { place: "flat", moving: false, activity: "kitchen" };
    where["lucia"] = { place: "flat", moving: false, sleeping: true };
    where["alma"] = { place: "flat", moving: false, activity: "living" };
    const input = world.wakeInput("diego", { reach: [], posts: [], messages: 0 });
    expect(input.people).toEqual([]);
    expect(world.nextTo("diego", "alma")).toBe(false);
    expect(input.spots).toEqual(["living room", "bedroom", "bathroom"]);
    world.of("diego").spot = "bedroom";
    expect(world.wakeInput("diego", { reach: [], posts: [], messages: 0 }).people.map(p => p.at)).toEqual(["bedroom, asleep"]);
  });
});

it("holds a bathroom task until its simulated deadline despite early completion signals", () => {
  const { autonomy, view, world } = setup();
  view.simTimeSec = 100;
  world.of("lucia").spot = "bathroom";
  useThing(world, "lucia", "sink", "wash hands", () => {}, {
    onHomeAction(id, place, room, prop, action, duration) {
      expect([id, place, room, prop, action, duration]).toEqual(["lucia", "flat", "bathroom", "sink", "wash hands", 30]);
      autonomy.startTask(id, action, duration);
    },
  });
  autonomy.wake("lucia", "finished task");
  view.simTimeSec = 129;
  expect(autonomy.selectWakes(1, new Set())).toEqual([]);
  view.simTimeSec = 130;
  expect(autonomy.selectWakes(2, new Set()).map(a => a.id)).toEqual(["lucia"]);
});

it.each(["called", "called?", "heard?", "bumped into Joe", "a message", "woke up", "Joe just woke up", "emergency", "107", "health", "arrived"])(
  "%s can get attention without losing the physical completion", (reason) => {
    const { autonomy, view } = setup();
    view.simTimeSec = 0;
    view.simRate = 60;
    autonomy.startTask("nico", "read", 180);
    autonomy.wake("nico", reason);
    view.simTimeSec = reason.includes("woke up") ? 6 : 30;
    expect(autonomy.selectWakes(1, new Set()).map(a => a.id)).toEqual(["nico"]);
    expect(autonomy.tasks.current("nico")?.action).toBe("read");
    view.simTimeSec = 180;
    expect(autonomy.selectWakes(2, new Set()).map(a => a.id)).toEqual(["nico"]);
    expect(autonomy.tasks.current("nico")).toBeUndefined();
    expect(autonomy.selectWakes(3, new Set())).toEqual([]);
  },
);

it("syncs the initial bedroom and alerts only awake housemates on waking", () => {
  const { view, world, agents, where } = setup();
  where["lucia"]!.activity = "bath";
  where["alma"]!.sleeping = true;
  const spots: string[] = [], wakes: string[] = [];
  const sleep = createSleepBridge({
    mind, agents, seed: "test", view, world: () => world, track: p => p, askDream: () => null,
    onFailed: error => { throw error; }, onSleep: () => {},
    onSpot: (id, place, room) => { spots.push([id, place, room].join("/")); },
    onWake: (id, why) => { wakes.push(id + "/" + why); },
  });
  sleep.step();
  sleep.step();
  expect(world.record.filter(e => e.kind === "sleep")).toMatchObject([{ agent: "alma", reason: "asleep at start", room: "bedroom" }]);
  expect(world.record.filter(e => e.kind === "spot")).toHaveLength(3);
  expect(spots).toContain("lucia/flat/bedroom");
  sleep.goToSleep("diego", true);
  sleep.arouse("diego", "alarm", 1);
  expect(wakes.filter(w => w.includes("just woke up"))).toEqual(["lucia/Diego Ruiz just woke up"]);
});

it("wakes a waiting resident for meals without a day trip and caps quiet waits", () => {
  const { autonomy, agents, view, world } = setup();
  view.simTimeSec = 0;
  agents[3]!.meals = [{ kind: "breakfast", start: 480, end: 490 }];
  autonomy.noteOutcome("nico", 0, false, false, "breakfast");
  autonomy.selectWakes(0, new Set());
  view.simTimeSec = 16;
  expect(autonomy.selectWakes(1, new Set())).toContain(agents[3]);
  expect(world.of("nico").notes).toContain("It is breakfast time at home.");
  autonomy.noteOutcome("nico", 1, false, false, "someone");
  view.simTimeSec += 360;
  expect(autonomy.selectWakes(2, new Set())).toContain(agents[3]);
});

it("delivers normal speech verbatim within one room even across different furniture", () => {
  const { world } = setup();
  world.of("lucia").spot = "sewing table";
  world.of("diego").spot = "sofa";
  for (let i = 0; i < 20; i++) {
    const text = "I'll get the kettle going.";
    expect(world.speak("lucia", text, "normal").heardDetails).toContainEqual(expect.objectContaining({ agent: "diego", band: "clear", text }));
  }
});

it("a physical interruption cancels just that task even if the agent is busy", () => {
  const { autonomy, view, world } = setup();
  view.simTimeSec = 100;
  view.simRate = 60;
  autonomy.startTask("lucia", "make mate", 75);
  world.of("lucia").spot = "bathroom";
  view.simTimeSec = 120;
  autonomy.advanceTasks();
  view.simTimeSec = 175;
  expect(autonomy.selectWakes(2, new Set())).toEqual([]);
  expect(world.record.filter(e => e.kind === "task_end")).toMatchObject([{ agent: "lucia", status: "interrupted", reason: "left the room" }]);
});

it("preserves an addressed question before a burst of unrelated speech while reading", async () => {
  const { autonomy, view, world, agents, where } = setup();
  view.simTimeSec = 0;
  for (const id of ["lucia", "diego", "alma"]) where[id] = { place: "flat", moving: false, activity: "read" };
  autonomy.startTask("lucia", "read", 170);
  world.speak("alma", "Mom, can you see this?", "normal", "lucia");
  expect(world.of("diego").heard.at(-1)?.called).toBe(false);
  for (let i = 0; i < 6; i++) world.speak("diego", "Comment " + i, "normal");
  view.simTimeSec = 8;
  expect(autonomy.selectWakes(1, new Set()).map(a => a.id)).toContain("lucia");
  const parts = wakeParts(world.wakeInput("lucia", { reach: [], posts: [], messages: 0 }));
  const lucia = agents[0];
  if (!lucia) throw Error("Missing Lucía");
  const delivered = await autonomy.enrichWake(lucia, parts, "", "");
  expect(delivered.map(s => s.text)).toContain("Mom, can you see this?");
  expect(parts.news.join(" ")).toContain("Underway: read");
  expect(autonomy.tasks.current("lucia")?.action).toBe("read");
});

it("paces speech by the line being heard and never cancels the concurrent physical task", () => {
  const { world, autonomy, view } = setup();
  view.simTimeSec = 300;
  autonomy.startTask("diego", "wash hands", 30);
  world.speak("lucia", "Could you please let me know if we still have the blue bag I used the other day for the shopping?", "normal", "diego");
  const end = world.of("diego").heard.at(-1)?.untilSec ?? 0;
  expect(end - 300).toBeGreaterThanOrEqual(5);
  view.simTimeSec = end - 1;
  expect(autonomy.selectWakes(1, new Set()).some(a => a.id === "diego")).toBe(false);
  view.simTimeSec = end + 1;
  expect(autonomy.selectWakes(2, new Set()).some(a => a.id === "diego")).toBe(true);
  expect(autonomy.tasks.current("diego")?.action).toBe("wash hands");
  world.speak("diego", "Yes.", "normal", "lucia");
  expect(world.of("diego").said.at(-1)?.untilSec).toBe(view.simTimeSec + 1);
});

it("retains a person's own decisions across a room change without sharing someone else's private history", () => {
  const { world, view, where } = setup();
  world.speak("diego", "I'll stay in with her.", "normal", "lucia");
  world.log("leave-item", { agent: "lucia", place: "flat", item: "milk", spot: "doorway" });
  world.log("deliberation", { agent: "diego", thought: "private worry" });
  world.log("phone", { agent: "lucia", to: "nico", text: "quiet favor" });
  where["diego"] = { moving: true, to: "shop" };
  const own = recentExperience(world, "diego", view.minute + 18);
  expect(own).toContain("I'll stay in with her.");
  expect(own).not.toMatch(/private worry|quiet favor|milk/);
  expect(recentExperience(world, "lucia", view.minute + 18)).toContain("left milk");
  expect(recentExperience(world, "diego", view.minute + 61)).toBe("");
  expect(physicalContext(world, "diego", view)).toContain("Already walking");
});

it("shows an occupied kettle to the same room, wakes someone waiting for it and restores the action on release", () => {
  const { world, view, autonomy } = setup();
  view.simTimeSec = 0;
  world.of("alma").spot = "bedroom";
  autonomy.startTask("diego", "make coffee", 75, 0, { place: "flat", room: "kitchen", prop: "kettle", taskId: "one" });
  expect(world.workInSight("lucia").notes[0]).toContain("Diego Ruiz is using the kettle");
  expect(world.workInSight("alma").notes).toEqual([]);
  expect(world.workInSight("nico").notes).toEqual([]);
  expect(world.targets("lucia").fields["use.thing"]).not.toContain("kettle");
  expect(world.wakeInput("lucia", { reach: [], posts: [], messages: 0 }).things.join(" ")).not.toContain("kettle:");
  autonomy.noteOutcome("lucia", 0, false, false, "kettle");
  view.simTimeSec = 75;
  expect(autonomy.selectWakes(1, new Set()).map(p => p.id)).toEqual(["diego"]);
  expect(world.targets("lucia").fields["use.thing"]).toContain("kettle");
  expect(world.of("lucia").notes).toContain("The kettle is free.");
  expect(world.of("alma").notes).not.toContain("The kettle is free.");
  view.simTimeSec = 95;
  expect(autonomy.selectWakes(2, new Set(["diego"])).some(p => p.id === "lucia")).toBe(false);
  expect(autonomy.selectWakes(3, new Set()).some(p => p.id === "lucia")).toBe(true);
});

it("hears a conversational partner while boiling water without losing the task", () => {
  const { world, view, autonomy } = setup();
  view.simTimeSec = 20;
  world.of("alma").spot = "bedroom";
  autonomy.startTask("diego", "make coffee", 75);
  world.speak("lucia", "Coffee's nearly gone. I'm going to Día later.", "normal");
  view.simTimeSec = 30;
  expect(autonomy.selectWakes(1, new Set()).map(p => p.id)).toContain("diego");
  expect(autonomy.tasks.current("diego")?.action).toBe("make coffee");
});

it("can notice a third person joining a meal without interrupting a reader or ending the meal", () => {
  const { view, autonomy } = setup();
  view.simTimeSec = 20;
  autonomy.startTask("diego", "eat", 180);
  autonomy.startTask("lucia", "read", 180);
  for (const id of ["diego", "lucia"]) autonomy.wake(id, "entered room");
  view.simTimeSec = 36;
  expect(autonomy.selectWakes(1, new Set()).map(a => a.id)).toEqual(["diego"]);
  expect(autonomy.tasks.current("diego")?.action).toBe("eat");
});
