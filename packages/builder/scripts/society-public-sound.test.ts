import { expect, it } from "vitest";
import { APPLAUSE_CUE, auditBehavior, buildBehaviorTrace, validateSociety, wakeParts } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { setup } from "./society-autonomy-fixture.ts";
import { headlessSocietyInput } from "./society-headless.ts";
import { applauseClock } from "./society-public-sound.ts";
import { matchHomeProp } from "./society-home-rooms.ts";
import { logWake, sensedSituation } from "./society-turn-evidence.ts";
import { useThing } from "./society-use.ts";

it("uses the public calendar and city, independently of the household's earlier visual routine", () => {
  const p = validateSociety(registryDocument("society/scene-covid-couple"));
  const spec = headlessSocietyInput(p);
  expect(spec.calendarPlace).toEqual({ city: "buenos-aires-almagro", timeZone: "America/Argentina/Buenos_Aires" });
  const current = applauseClock(spec);
  expect(current(20 * 60 + 53)).toBeUndefined();
  expect(current(1259)).toBeUndefined();
  expect(current(1260)).toBe("ar-aplauso-21");
  expect(current(1262)).toBe("ar-aplauso-21");
  expect(current(1263)).toBeUndefined();
  expect(current(1260, 90)).toBeUndefined();
  expect(current(1260, 0)).toBe("ar-aplauso-21");
  expect(applauseClock({ startDate: spec.startDate })(1260)).toBeUndefined();
  expect(applauseClock({ calendarPlace: spec.calendarPlace })(1260)).toBeUndefined();
});

it("delivers the sound once per eligible listener without inventing applause, a participant or a motive", async () => {
  const { view, autonomy, agents, world, where, clock } = setup();
  const actor = agents.find(a => a.id === "lucia");
  if (!actor) throw new Error("missing actor");
  view.simTimeSec = 75600;
  clock.minute = 1260;
  clock.time = "21:00";
  view.applause = "ar-aplauso-21";
  world.of("lucia").spot = "living room";
  world.of("diego").spot = "bathroom";
  where.alma = { moving: false, place: "flat", sleeping: true };
  autonomy.startTask("lucia", "read", 600);
  const turns = [];
  for (let i = 0; i <= 10; i++) {
    view.tick = i;
    view.simTimeSec = 75600 + i;
    world.clock(i);
    for (const a of autonomy.selectWakes(i, new Set())) {
      if (a.id !== actor.id) continue;
      turns.push(i);
      const parts = wakeParts(world.wakeInput(actor.id, { messages: 0, posts: [], reach: [] }));
      const situation = sensedSituation(parts, world, actor, view);
      expect(situation.situation).toContain(APPLAUSE_CUE);
      expect(situation.heardLines).toHaveLength(0);
      const heard = await autonomy.enrichWake(actor, parts, "", "");
      const prompt = autonomy.formatDeltaWake(actor, parts, "", true);
      expect(prompt).toContain(APPLAUSE_CUE);
      logWake(world, actor.id, i, prompt, heard, view);
    }
  }
  expect(turns).toHaveLength(1);
  expect(autonomy.tasks.current("lucia")?.action).toBe("read");
  expect(world.record.filter(e => e.phase === "within-range").map(e => e.agent)).toEqual(["lucia"]);
  expect(world.record.some(e => e.kind === "heard")).toBe(false);
  view.applause = undefined;
  view.simTimeSec += 180;
  clock.minute = 1263;
  clock.time = "21:03";
  view.tick = 190;
  world.clock(190);
  autonomy.selectWakes(190, new Set());
  const parts = wakeParts(world.wakeInput(actor.id, { messages: 0, posts: [], reach: [] }));
  expect(sensedSituation(parts, world, actor, view).situation).not.toContain(APPLAUSE_CUE);
  const audit = auditBehavior(buildBehaviorTrace({ worldEvents: world.record, durationSec: 191, simSecondsPerTick: 1 }));
  expect(audit.review.publicSound).toMatchObject({ actions: [], mentions: [], events: [
    { ended: true, notices: [{ agent: "lucia", promptedAfterSec: turns[0], action: null }] },
  ] });
});

it("requires a real action at the window, which different residents can use together", () => {
  const { world, view } = setup();
  const attempt = (id: string) => useThing(world, id, "window", "clap along for 2 min", () => {}, {
    checkHomeAction: () => undefined,
    onHomeAction: () => {},
  });
  world.of("lucia").spot = "kitchen";
  expect(attempt("lucia")).toContain("Walk to living room");
  world.of("lucia").spot = "living room";
  expect(world.targets("lucia").dependent?.["use.action"]?.options.window).not.toContain("applaud");
  view.applause = "ar-aplauso-21";
  for (const id of ["lucia", "diego"]) {
    world.of(id).spot = "living room";
    expect(attempt(id)).toContain("applaud at the window (120s)");
    expect(world.targets(id).dependent?.["use.action"]?.options.window).toContain("applaud");
  }
  expect(matchHomeProp("living room", "balcony", "applaud")).toMatchObject({ ok: true, durationSec: 60 });
  expect(matchHomeProp("living room", "window", "clap for 100 min")).toMatchObject({ ok: false });
});
