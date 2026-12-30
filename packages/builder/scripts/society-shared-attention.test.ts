import { expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import { setup } from "./society-autonomy-fixture.ts";
import { groundedSituation, logWake } from "./society-turn-evidence.ts";

function kitchen() {
  const { agents, world, view, autonomy, where } = setup();
  const advance = (s: number) => { view.simTimeSec = 28800 + s; view.tick = s; };
  advance(0);
  for (const spec of agents) {
    if (spec.home === "flat") world.of(spec.id).spot = "kitchen";
    autonomy.noteOutcome(spec.id, 0, false, false);
  }
  const eat = (id: string, s = 1, durationSec = 180) => {
    advance(s);
    autonomy.startTask(id, "eat", durationSec, s, { taskId: id + "-meal", prop: "table", place: "flat", room: "kitchen" });
  };
  const select = (s: number, busy: string[] = []) => {
    advance(s);
    return autonomy.selectWakes(s, new Set(busy)).map(a => a.id);
  };
  return { agents, world, where, view, autonomy, select, eat, advance };
}

it("makes a meal visible during a quiet wait even if the announcement addressed someone else", async () => {
  const { agents, world, view, autonomy, select, eat } = kitchen();
  const observer = agents.find(s => s.id === "diego");
  if (!observer) throw Error("missing observer");
  world.speak("lucia", "Alma, breakfast's ready.", "normal");
  eat("alma", 3);
  expect(select(3)).not.toContain("diego");
  expect(select(20, ["lucia"])).toEqual([]);
  expect(select(21)).toContain("diego");
  expect(autonomy.tasks.current("diego")).toBeUndefined();
  expect(autonomy.tasks.current("alma")?.taskId).toBe("alma-meal");
  const parts = wakeParts(world.wakeInput("diego", { posts: [], messages: 0, reach: [] }));
  groundedSituation(parts, world, observer, view);
  const presented = await autonomy.enrichWake(observer, parts, "", "");
  const text = autonomy.formatDeltaWake(observer, parts, "", true);
  logWake(world, observer.id, 21, text, presented);
  expect(text).toContain("Alma Ruiz is using the table to eat.");
  expect(text).toContain("Alma, breakfast's ready.");
  expect(world.record.at(-1)).toMatchObject({ heardLines: [expect.any(String)], visibleTasks: ["alma-meal"] });
  autonomy.noteOutcome("diego", 21, false, false);
  eat("lucia", 22);
  expect(select(50)).not.toContain("diego");
});

it("lets someone explicitly waiting for food notice it, without interrupting another purpose", () => {
  for (const goal of ["07:55", "a call", "breakfast at 08:30", "breakfast", "la comida"]) {
    const { autonomy, select, eat } = kitchen();
    autonomy.noteOutcome("diego", 0, false, false, goal);
    autonomy.noteOutcome("lucia", 0, false, false, "the kettle");
    eat("alma");
    expect(select(17).includes("diego")).toBe(goal === "breakfast" || goal === "la comida");
    expect(select(18)).not.toContain("lucia");
  }
});

it("skips people elsewhere, asleep, walking, already busy or no longer in sight at the next turn", () => {
  for (const mode of ["away", "leaves", "asleep", "busy", "reading", "walking", "finished"]) {
    const { world, where, eat, select, autonomy } = kitchen();
    if (mode === "away") world.of("diego").spot = "living room";
    if (mode === "asleep") where["diego"] = { place: "flat", moving: false, sleeping: true };
    if (mode === "walking") where["diego"] = { place: "flat", moving: true };
    if (mode === "reading") where["diego"] = { place: "flat", moving: false, activity: "read" };
    if (mode === "busy") autonomy.startTask("diego", "write list", 90, 0);
    eat("alma", 1, mode === "finished" ? 4 : 180);
    if (mode === "leaves") world.of("diego").spot = "bedroom";
    expect(select(17), mode).not.toContain("diego");
    expect(select(18), mode).not.toContain("diego");
    if (mode === "busy") expect(autonomy.tasks.current("diego")?.action).toBe("write list");
  }
});

it("does not draw someone back to a meal they just finished or suppress a direct question", () => {
  const { eat, select, autonomy, world } = kitchen();
  eat("diego", 0, 60);
  select(30);
  expect(select(60)).toContain("diego");
  autonomy.noteOutcome("diego", 60, false, false);
  eat("alma", 62);
  expect(select(82)).not.toContain("diego");
  world.speak("lucia", "Diego, where's the key?", "normal");
  expect(select(90)).toContain("diego");
});

it("lets company catch a diner's attention in a long quiet meal without ending it or compelling speech", () => {
  const { autonomy, eat, select, world } = kitchen();
  eat("lucia", 1, 900);
  eat("diego", 2, 900);
  eat("alma", 3, 900);
  expect(select(100)).not.toContain("lucia");
  const turns = [select(265), select(266), select(267)].flat();
  expect(turns.filter(id => id !== "nico").sort()).toEqual(["alma", "diego", "lucia"]);
  expect(autonomy.tasks.current("lucia")?.action).toBe("eat");
  expect(world.record.some(e => e.kind === "say")).toBe(false);
});

it("does not interrupt a solitary meal, or a chosen quiet interval with someone present", () => {
  const { autonomy, eat, select, world, advance } = kitchen();
  eat("lucia", 1, 900);
  for (const id of ["diego", "alma"]) world.of(id).spot = "living room";
  expect(select(300)).not.toContain("lucia");
  advance(301);
  autonomy.noteOutcome("lucia", 301, false, false, "the toast");
  world.of("diego").spot = "kitchen";
  expect(select(302)).not.toContain("lucia");
  expect(select(480)).not.toContain("lucia");
  expect(autonomy.tasks.current("lucia")?.action).toBe("eat");
});

it("holds ordinary unsignalled opportunities while the room is occupied, including outside meals", () => {
  const { select, world } = kitchen();
  for (const id of ["lucia", "diego", "alma"]) world.of(id).spot = "living room";
  for (const sec of [270, 271, 272]) expect(select(sec, ["alma"]).filter(id => id !== "nico")).toEqual([]);
  const turns = [273, 274, 275].map(sec => select(sec).filter(id => id !== "nico"));
  expect(turns.map(list => list.length)).toEqual([1, 1, 1]);
  expect(turns.flat().sort()).toEqual(["alma", "diego", "lucia"]);
  expect(select(276).filter(id => id !== "nico")).toEqual([]);
});

it("can interrupt a solitary meal for a planned departure without silently canceling it", () => {
  const { agents, eat, world, select, autonomy } = kitchen();
  const lucia = agents.find(a => a.id === "lucia");
  if (!lucia) throw Error("missing diner");
  lucia.day = [{ at: 481, to: "shop" }];
  for (const id of ["diego", "alma"]) world.of(id).spot = "living room";
  eat("lucia", 1, 900);
  expect(select(1)).not.toContain("lucia");
  expect(select(20)).toContain("lucia");
  expect(select(30)).not.toContain("lucia");
  expect(autonomy.tasks.current("lucia")?.taskId).toBe("lucia-meal");
});

function readers() {
  const scene = kitchen();
  for (const id of ["lucia", "diego"]) {
    scene.autonomy.startTask(id, "read", 900, 0, { taskId: id + "-book", prop: "book", place: "flat", room: "kitchen" });
  }
  const selected = (s: number) => scene.select(s).filter(id => id !== "alma" && id !== "nico");
  return { ...scene, selected };
}

it("lets someone notice a voice after quiet without prescribing any reply or ending their work", async () => {
  const { world, autonomy, view, agents, advance, selected } = readers();
  advance(150);
  world.speak("alma", "Morning.", "normal");
  expect(selected(150)).toEqual([]);
  expect(selected(151)).toEqual([]);
  const heard = [];
  for (let s = 152; s <= 159; s++) {
    const choices = selected(s);
    expect(choices.length).toBeLessThanOrEqual(1);
    for (const id of choices) {
      const observer = agents.find(a => a.id === id);
      if (!observer) throw Error("Missing actor");
      const parts = wakeParts(world.wakeInput(id, { posts: [], messages: 0, reach: [] }));
      const fresh = await autonomy.enrichWake(observer, parts, "", "");
      logWake(world, id, s, autonomy.formatDeltaWake(observer, parts, "", true), fresh, view);
      expect(fresh.map(line => line.text)).toContain("Morning.");
      heard.push(id);
      autonomy.noteOutcome(id, s, false, false);
    }
  }
  expect(new Set(heard)).toEqual(new Set(["diego", "lucia"]));
  expect(world.record.filter(r => r.kind === "say")).toHaveLength(1);
  for (const id of heard) expect(autonomy.tasks.current(id)?.taskId).toBe(id + "-book");
  advance(160);
  world.speak("alma", "I left my pencils here.", "normal");
  expect(selected(170)).toEqual([]);
  advance(240);
  world.speak("alma", "There is someone outside.", "normal");
  expect(selected(250)).toHaveLength(1);
});

it("does not force attention for a whisper, another listener's line or background activity", () => {
  for (const which of ["whisper", "addressed", "fresh", "other room"]) {
    const { world, selected, advance } = readers();
    const t = which === "fresh" ? 10 : 150;
    if (which === "other room") world.of("alma").spot = "living room";
    advance(t);
    world.speak("alma", "The pencils are here.", which === "whisper" ? "whisper" : "normal",
      which === "addressed" ? "lucia" : undefined);
    expect(selected(t + 10)).toEqual(which === "addressed" ? ["lucia"] : []);
    expect(selected(t + 11)).toEqual([]);
  }
});
