import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { expect, it } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";
import { textComposer } from "./society-phone.ts";
import { inFlight } from "./society-talk-bridge.ts";
import { createTasks } from "./society-tasks.ts";
import { useThing } from "./society-use.ts";

function studio(step = 1) {
  const { world, where, view, wakes } = setup();
  const completed: string[] = [], errors: unknown[] = [];
  const tasks = createTasks(world, (t, state) => { if (state === "completed") completed.push(t.action); });
  const place = world.places.get("flat");
  if (!place) throw Error("Missing studio");
  place.setup.spots.push({ name: "sewing table", outside: false }, { name: "cello case", outside: false });
  for (const id of ["lucia", "diego"]) world.of(id).spot = "living room";
  world.addItem("lucia", { id: "phone", label: "phone", kind: "tool", count: 1 });
  const flight = inFlight();
  const phone = textComposer(world, "test", flight.track, e => errors.push(e), tasks);
  const time = (sec: number) => {
    view.tick = sec / step;
    view.simTimeSec = sec;
    view.simSecondsPerTick = step;
    world.clock(sec / step);
    phone.advance();
    tasks.advance(sec);
  };
  const use = (thing = "cello case", what = "tune", who = "lucia") => useThing(world, who, thing, what, () => {}, {
    checkHomeAction: phone.occupied,
    onHomeAction(agent, place, room, prop, action, durationSec, taskId, _tool, _portion, resumedFrom) {
      tasks.start({ agent, place, room, prop, action, durationSec, taskId, ...(resumedFrom && { resumedFrom }), startedSec: world.seconds() });
    },
  });
  const text = "Does six still work for you?";
  const write = () => {
    phone.start("lucia", "diego", text, async messageId => {
      world.log("phone", { agent: "lucia", to: "diego", text, messageId, composed: true });
    });
    const at = world.seconds();
    const draft = world.record.findLast(e => e.kind === "phone-draft");
    return at + step * Math.ceil(Number(draft?.durationSec) / step);
  };
  const audit = () => auditBehavior(buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: step, durationSec: world.seconds() + step }));
  time(0);
  return { world, where, errors, completed, tasks, flight, phone, wakes, time, use, write, audit };
}

it.each([1, 5, 60])("preserves progress over a text and leaves it up to the person whether to resume, step %i", async step => {
  const m = studio(step);
  expect(m.use("sewing table", "sew mask")).toContain("180s");
  m.time(60);
  const due = m.write();
  expect(m.tasks.current("lucia")).toBeUndefined();
  expect(m.use("sewing table", "sew mask")).toMatch(/already typing/);
  expect(m.completed).toEqual([]);
  expect(m.world.workProgress.describe("lucia", "flat", "living room", 60).join(" ")).toContain("120s");
  m.time(due);
  await m.flight.idle();
  expect(m.tasks.current("lucia")).toBeUndefined();
  expect(m.wakes.filter(w => w.includes("Finished typing"))).toHaveLength(1);
  expect(m.use("sewing table", "sew mask")).toContain("120s remaining");
  m.time(due + 120);
  expect(m.completed).toEqual(["sew mask"]);
  expect(m.audit().activity).toMatchObject({ errors: [], typing: [] });
  expect(m.audit().texts.timing.errors).toEqual([]);
  expect(m.errors).toEqual([]);
});

it("keeps a chosen duration when a draft immediately takes both hands in the same turn", async () => {
  const m = studio();
  expect(m.use("cello case", "practice for 5 min")).toContain("300s");
  const end = m.write();
  m.time(end);
  await m.flight.idle();
  expect(m.use("cello case", "practice")).toContain("300s remaining");
  m.time(end + 300);
  expect(m.audit().activity).toMatchObject({ errors: [], typing: [] });
  expect(m.completed).toEqual(["practice"]);
});

it("prevents concurrent tuning even when typing starts first, without blocking unrelated choices or other people", async () => {
  const m = studio();
  const end = m.write();
  expect(m.use()).toMatch(/already typing/);
  expect(m.use("window", "look outside")).toContain("30s");
  expect(m.use("cello case", "tune", "diego")).toContain("60s");
  m.time(end);
  await m.flight.idle();
  expect(m.use()).toContain("Diego");
  m.time(30);
  m.time(60);
  expect(m.use()).toContain("60s");
  expect(m.audit().activity.errors).toEqual([]);
  expect(m.audit().activity.typing).toMatchObject([{ exclusive: false }]);
});

it("sends a draft during quiet work without a hand cue and releases a cancelled draft", async () => {
  const m = studio();
  expect(m.use("desk", "use laptop")).toContain("180s");
  const end = m.write();
  m.time(end);
  await m.flight.idle();
  expect(m.tasks.current("lucia")?.action).toBe("use laptop");
  expect(m.wakes.filter(w => w.includes("Finished typing"))).toEqual([]);
  expect(m.use()).toContain("60s");
  m.time(end + 10);
  m.write();
  m.where.lucia = { place: "flat", moving: false, sleeping: true };
  m.time(end + 11);
  m.where.lucia = { place: "flat", moving: false };
  expect(m.phone.status("lucia")).toBe("");
  expect(m.use()).toContain("50s remaining");
  expect(m.audit().activity.errors).toEqual([]);
  expect(m.audit().texts.timing.drafts.map(d => d.status)).toEqual(["sent", "cancelled"]);
});

it("retains already earned work after another immediate switch on resuming", async () => {
  const m = studio();
  expect(m.use("cello case", "practice for 5 min")).toContain("300s");
  m.time(70);
  const end = m.write();
  m.time(end);
  await m.flight.idle();
  expect(m.use("cello case", "practice")).toContain("230s remaining");
  expect(m.use("window", "look outside")).toContain("30s");
  m.time(end + 30);
  expect(m.use("cello case", "practice")).toContain("230s remaining");
  m.time(end + 260);
  expect(m.completed).toEqual(["look outside", "practice"]);
  expect(m.audit().activity.errors).toEqual([]);
});
