import { expect, it } from "vitest";
import { clockTime, wakeParts } from "@noopolis/model";
import { setup } from "./society-autonomy-fixture.ts";
import { groundedSituation } from "./society-turn-evidence.ts";
import { recentExperience } from "./society-continuity.ts";
import { shelfRecall } from "./society-shelf-recall.ts";

const words = "They moved the flour over here. The milk is in the dairy case.";
const item = "Pureza 0000 flour";
function visit() {
  const { clock, agents, world, where, view, autonomy } = setup();
  const spec = agents.find(a => a.id === "lucia");
  if (!spec) throw Error("Missing shopper");
  const step = (tick: number) => {
    clock.minute = 480 + Math.floor(tick / 60);
    clock.time = clockTime(clock.minute);
    Object.assign(view, { tick, simTimeSec: 28800 + tick, simSecondsPerTick: 1 });
    world.clock(tick);
  };
  where.lucia = { moving: false, place: "shop" };
  step(1);
  const pick = { agent: "lucia", place: "shop", item, section: "aisle 2" };
  world.log("pick", pick);
  step(40);
  world.speak("nico", words, "normal", "lucia");
  step(45);
  world.log("pick", { ...pick, section: "dairy", item: "milk" });
  step(60);
  const remark = world.of("lucia").heard.at(-1);
  if (!remark) throw Error("Missing receipt");
  remark.read = true;
  where.lucia = { moving: false, place: "flat" };
  step(125);
  return { world, spec, view, autonomy, remark, step };
}

it("anchors the actual quote in both prompt formats without inventing an earlier milk pickup", async () => {
  const { world, spec, view, autonomy } = visit();
  const parts = wakeParts(world.wakeInput(spec.id, { posts: [], messages: 0, reach: [] }));
  const situation = groundedSituation(parts, world, spec, view);
  await autonomy.enrichWake(spec, parts, "", "");
  const note = "“" + words + "” (08:00 you picked " + item + " in aisle 2 before this remark)";
  for (const text of [recentExperience(world, spec.id, view.minute), situation, autonomy.formatDeltaWake(spec, parts, "", true)]) {
    expect(text).toContain(note);
    expect(text).not.toContain("picked milk");
  }
  expect(recentExperience(world, "diego", view.minute)).not.toContain(note);
});

it("cannot draw on masked words, other shoppers, later picks, a different visit or an earlier session", () => {
  const { world, remark, view, step } = visit();
  for (const patch of [{ read: false }, { band: "partial" as const }, { speaker: "Another" }, { called: false },
    { place: "flat" }, { untilSec: world.seconds() + 1 }, { line: "other" }, { text: "They moved flour." }])
    expect(shelfRecall(world, "lucia", { ...remark, ...patch }, view.minute)).toBe("");
  const pick = world.record.find(e => e.kind === "pick");
  if (!pick) throw Error("Missing pick");
  for (const patch of [{ agent: "diego" }, { tick: 40 }, { place: "flat" }, { reserved: true }, { section: "" }]) {
    const original = { ...pick };
    Object.assign(pick, patch);
    expect(shelfRecall(world, "lucia", remark, view.minute)).toBe("");
    Object.assign(pick, original, { reserved: false });
  }
  expect(shelfRecall(world, "lucia", remark, view.minute)).toContain("aisle 2");
  for (const kind of ["arrive", "session"]) {
    world.record.splice(world.record.indexOf(pick) + 1, 0, { ...pick, kind });
    expect(shelfRecall(world, "lucia", remark, view.minute)).toBe("");
    world.record.splice(world.record.indexOf(pick) + 1, 1);
  }
  step(700);
  expect(shelfRecall(world, "lucia", remark, view.minute)).toBe("");
});
