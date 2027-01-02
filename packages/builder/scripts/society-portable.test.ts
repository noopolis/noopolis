import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { expect, it } from "vitest";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { handoffTools } from "./society-handoff.ts";
import { createTasks } from "./society-tasks.ts";
import { useThing } from "./society-use.ts";
import { createWorld, worldPlace } from "./society-world.ts";

function home(masks = false) {
  const place = worldPlace({ id: "flat", kind: "home", name: "Flat", bundles: [
    { bundle: "room-with-rules", params: { signs: ["A picture of pencils and a crayon drawing on the wall."] } },
    { bundle: "household-items", params: masks
      ? { sewingtable: ["cotton mask", "cotton mask"] } : { fridge: ["Pat's colored pencils"], desk: ["key", "key"] } },
  ] });
  const agents = ["Pat", "Sam"].map((name): AgentMindSpec => ({
    items: [{ id: name + "-book", label: "book", kind: "tool", count: 1 }, { id: name + "-drawing", label: "drawing book", kind: "tool", count: 1 }],
    id: name.toLowerCase(), name, home: place.id, body: "llm", rules: "deterministic", voice: false,
  }));
  const view: WorldView = { places: [place], minute: 480, time: "08:00", tick: 0, simTimeSec: 28800,
    where: () => ({ place: place.id, moving: false }) };
  const world = createWorld({ seed: "tools", agents, places: [place], view, wake() {} });
  world.settle(new Map());
  const completed: string[] = [];
  const tasks = createTasks(world, (task, status) => { if (status === "completed") completed.push(task.action); });
  const act = (id: string) => handoffTools({ world, wake() {}, acted() {} }, id, (params, key) => String(Reflect.get(params, key) ?? ""));
  const draw = (id: string, name: string) => useThing(world, id, name, "draw", () => {}, {
    checkHomeAction: tasks.occupied,
    onHomeAction(task) {
      tasks.start({ ...task, startedSec: world.seconds() });
    },
  });
  const advance = (tick: number) => {
    view.tick = tick;
    view.simTimeSec = 28800 + tick;
    tasks.advance(world.seconds());
  };
  const evidence = () => auditBehavior(buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1, durationSec: 330 }));
  return { world, act, draw, advance, tasks, completed, evidence };
}

it("moves one set of pencils from the fridge through two pairs of hands to a shared desk", () => {
  const { world, act, draw, advance, tasks, completed, evidence } = home();
  const visible = (id: string) => world.wakeInput(id, { posts: [], messages: 0, reach: [] }).things.join(" ");
  expect(visible("pat")).not.toContain("pencils");
  expect(draw("pat", "pencils")).toContain("need pencils");
  expect(act("pat").take({ item: "pencils" })).toContain("Nothing");
  world.of("pat").spot = "kitchen";
  expect(visible("pat")).toContain("Pat's colored pencils on the fridge (take)");
  expect(visible("pat")).not.toContain("pencils: draw");
  expect(draw("pat", "pencils")).toContain("need pencils");
  expect(act("pat").take({ item: "coloured pencil" })).toContain("You take");
  expect(visible("pat")).toContain("pencils: draw");
  expect(visible("sam")).not.toContain("pencils: draw");
  world.of("pat").spot = "living room";
  expect(act("pat").hand({ item: "pencils", to: "@sam" })).toContain("hold out");
  expect(draw("sam", "pencils")).toContain("need pencils");
  advance(5);
  expect(act("sam").take({ item: "colored pencils" })).toContain("You take");
  expect(draw("pat", "pencils")).toContain("need pencils");
  expect(act("sam").hand({ item: "pencils", to: "desk" })).toContain("on the desk");
  expect(draw("pat", "Pat's colored pencils")).toContain("180s");
  expect(tasks.current("pat")?.toolId).toBe("placed/flat/0");
  advance(55);
  expect(act("sam").take({ item: "pencils" })).toContain("You take");
  advance(56);
  expect(tasks.current("pat")).toBeUndefined();
  expect(completed).toEqual([]);
  expect(draw("pat", "pencils")).toContain("need pencils");
  expect(draw("sam", "drawing book")).toContain("180s");
  advance(236);
  expect(completed).toEqual(["draw"]);
  world.settle(new Map());
  expect(world.left.filter(t => t.item.label.includes("pencils"))).toEqual([]);
  expect(world.record.filter(e => e.kind === "portable-stock")).toHaveLength(1);
  const audit = evidence();
  expect(audit.activity.errors).toEqual([]);
  expect(audit.transfers.inconsistent).toEqual([]);
  expect(audit.transfers.portable.errors).toEqual([]);
  const pencil = audit.transfers.portable.tools.find(t => t.id === "placed/flat/0");
  expect(pencil?.owner).toBe("sam");
  expect(pencil?.steps.map(s => s.kind)).toEqual(["take", "hand", "take", "leave-item", "start", "take", "start", "completed"]);
});

it("draws only with paper in reach, says what is missing, and stops when the paper goes", () => {
  const { world, act, draw, tasks, advance, evidence } = home();
  const visible = (id: string) => world.wakeInput(id, { posts: [], messages: 0, reach: [] }).things.join(" ");
  const pat = world.of("pat");
  pat.items = pat.items.filter(i => i.label !== "drawing book");
  pat.spot = "kitchen";
  expect(act("pat").take({ item: "pencils" })).toContain("You take");
  expect(visible("pat")).not.toContain("pencils: draw");
  expect(draw("pat", "pencils")).toBe("You need paper or a sketchbook in hand or on a nearby work surface to draw.");
  expect(world.record.some(e => e.kind === "used")).toBe(false);
  for (const who of ["pat", "sam"]) world.of(who).spot = "living room";
  expect(act("sam").hand({ item: "drawing book", to: "desk" })).toContain("on the desk");
  expect(visible("pat")).toContain("pencils: draw");
  expect(draw("pat", "pencils")).toContain("180s");
  expect(tasks.current("pat")).toMatchObject({ toolId: "placed/flat/0", materialId: "Sam-drawing" });
  advance(20);
  expect(act("sam").take({ item: "drawing book" })).toContain("You take");
  advance(21);
  expect(world.record.at(-1)).toMatchObject({ kind: "task_end", status: "interrupted", reason: "materials out of reach" });
  expect(world.workProgress.describe("pat", "flat", "living room", world.seconds()).join(" ")).toContain("With the same paper");
  expect(evidence().transfers.portable.errors).toEqual([]);
});

it("preserves distinct physical copies with identical labels", () => {
  const { world, act, evidence } = home();
  for (const id of ["pat", "sam"]) expect(act(id).take({ item: "key" })).toContain("You take");
  expect(act("pat").take({ item: "key" })).toContain("Nothing");
  const key = (id: string) => world.of(id).items.find(i => i.label === "key")?.id;
  expect(key("pat")).toBeDefined();
  expect(key("pat")).not.toBe(key("sam"));
  expect(act("pat").hand({ item: "key", to: "@sam" })).toContain("hold out");
  expect(act("sam").take({ item: "key" })).toContain("You take");
  expect(act("sam").hand({ item: "key", to: "desk" })).toContain("on the desk");
  const audit = evidence().transfers.portable;
  expect(audit.errors).toEqual([]);
  expect(audit.tools.filter(t => t.item === "key").map(t => t.owner).sort()).toEqual(["", "sam"]);
});

it("can read a book you carry in the kitchen and loses it when passed to someone else", () => {
  const { world, act, tasks, advance, completed, evidence } = home();
  for (const who of ["pat", "sam"]) world.of(who).spot = "kitchen";
  const read = () => useThing(world, "pat", "book", "read for 5 minutes", () => {}, {
    onHomeAction(task) {
      tasks.start({ ...task, startedSec: world.seconds() });
    },
  });
  const books = (id: string) => world.targets(id).fields["use.thing"];
  expect(books("pat")).toContain("book");
  expect(read()).toContain("300s");
  expect(books("pat")).not.toContain("book");
  expect(tasks.description("pat", 0)).toContain("Underway: read");
  advance(10);
  expect(act("pat").hand({ to: "@sam", item: "book" })).toContain("hold out");
  expect(tasks.current("pat")).toBeUndefined();
  expect(world.record.at(-2)).toMatchObject({ kind: "task_end", status: "interrupted", reason: "handling an item" });
  advance(12);
  expect(act("sam").take({ item: "book" })).toContain("You take");
  advance(13);
  expect(books("pat")).not.toContain("book");
  expect(books("sam")).toContain("book");
  expect(read()).toContain("need a book");
  expect(completed).toEqual([]);
  expect(evidence().transfers.portable.errors).toEqual([]);
});

it("cannot swap an offered copy for another with the same name", () => {
  const { world, act } = home();
  const pat = world.of("pat");
  const original = pat.items[0];
  if (!original) throw Error("missing fixture book");
  expect(act("pat").hand({ item: "book", to: "@sam" })).toContain("hold out");
  pat.items = [{ ...original, id: "unrelated-book" }];
  expect(act("sam").take({ item: "book" })).toContain("no longer holds");
  pat.items.push(original);
  expect(act("sam").take({ item: "book" })).toContain("You take");
  expect(pat.items.map(i => i.id)).toEqual(["unrelated-book"]);
  expect(world.of("sam").items.map(i => i.id)).toEqual(["Sam-book", "Sam-drawing", "Pat-book"]);
});

it.each(["doorway", "sewing table"])("prefers the copy at the taker's own %s over another in the room", spot => {
  const { world, act, evidence, advance } = home(true);
  const item = "cotton mask";
  world.of("pat").spot = "living room";
  world.of("sam").spot = spot;
  advance(1);
  expect(act("pat").take({ item })).toContain("You take");
  const offered = world.of("pat").items.find(i => i.label === item)?.id;
  expect(offered).toBeDefined();
  expect(act("pat").hand({ item, to: "door" })).toContain("at the doorway");
  advance(6);
  expect(act("sam").take({ item })).toContain("You take");
  world.log("verb", { agent: "sam", place: "flat", room: "living room", verb: "take", spot, ok: true, params: { item } });
  const current = world.of("sam").items.find(i => i.label === item)?.id;
  expect(current).toBeDefined();
  expect(current === offered).toBe(spot === "doorway");
  expect(world.left.map(entry => entry.spot)).toEqual([spot === "doorway" ? "sewing table" : "doorway"]);
  const audit = evidence().transfers.portable;
  expect(audit.errors).toEqual([]);
  expect(audit.choices).toMatchObject([{ at: spot, selected: spot, local: true }]);
});

it("tracks the actual book on the sofa and stops reading when it leaves reach", () => {
  const { world, act, tasks, advance, completed, evidence } = home();
  for (const who of ["pat", "sam"]) world.of(who).spot = "living room";
  const visible = () => world.wakeInput("pat", { posts: [], messages: 0, reach: [] }).things.join(" ");
  const onSofa = () => useThing(world, "pat", "couch", "read for 5 minutes", () => {}, {
    checkHomeAction: tasks.occupied,
    onHomeAction(task) { tasks.start({ ...task, startedSec: world.seconds() }); },
  });
  expect(visible()).toContain("sofa: rest, read");
  expect(onSofa()).toContain("300s");
  expect(tasks.current("pat")).toMatchObject({ action: "read", prop: "sofa", toolId: "Pat-book" });
  expect(visible()).not.toContain("book: read");
  advance(10);
  expect(act("pat").hand({ to: "@sam", item: "book" })).toContain("hold out");
  advance(12);
  expect(tasks.current("pat")).toBeUndefined();
  expect(act("sam").take({ item: "book" })).toContain("You take");
  advance(13);
  expect(tasks.current("pat")).toBeUndefined();
  expect(visible()).toContain("sofa: rest");
  expect(visible()).not.toContain("sofa: rest, read");
  expect(onSofa()).toContain("need a book");
  expect(completed).toEqual([]);
  expect(evidence().transfers.portable.errors).toEqual([]);
});

it("does not silently restart a reading period by switching between book and sofa labels", () => {
  const { world, tasks } = home();
  world.of("pat").spot = "living room";
  const read = (thing: string) => useThing(world, "pat", thing, "read", () => {}, {
    checkHomeAction: tasks.occupied,
    onHomeAction(task) { tasks.start({ ...task, startedSec: world.seconds() }); },
  });
  expect(read("book")).toContain("start");
  expect(read("sofa")).toContain("already");
  expect(world.record.filter(e => e.kind === "used")).toHaveLength(1);
});

it("draws back an object held out when its holder starts to use it, and tells them", () => {
  const { world, act, tasks, evidence } = home();
  for (const who of ["pat", "sam"]) world.of(who).spot = "kitchen";
  world.addItem("pat", { id: "pen", label: "pen", kind: "tool", count: 1 });
  const offered = () => world.offers.map(o => o.item.label);
  for (const item of ["book", "pen"]) expect(act("pat").hand({ item, to: "@sam" })).toContain("hold out");
  useThing(world, "pat", "book", "read", () => {}, { onHomeAction: task => { tasks.start({ ...task, startedSec: world.seconds() }); } });
  expect(offered()).toEqual(["pen"]);
  expect(world.record.filter(e => e.kind === "withdraw-offer")).toMatchObject([{ agent: "pat", to: "sam", item: "book", reason: "use" }]);
  expect(world.of("pat").notes).toContain("You draw back the book.");
  expect(act("sam").take({ item: "book" })).not.toContain("You take");
  // Work that needs both hands takes back everything that is still held out.
  world.of("pat").spot = "living room";
  useThing(world, "pat", "window", "applaud", () => {}, { onHomeAction: task => { tasks.start({ ...task, startedSec: world.seconds() }); } });
  expect(offered()).toEqual([]);
  expect(world.of("pat").notes).toContain("You draw back the pen.");
  expect(evidence().transfers.portable.errors).toEqual([]);
});
